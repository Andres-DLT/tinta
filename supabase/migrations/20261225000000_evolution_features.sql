-- =============================================================================
-- Evolución completa de Tinta:
--   - Áreas/carpetas y favoritos por usuario
--   - Historial de versiones (snapshots) y restauración
--   - Comentarios en hilo con @menciones
--   - Plantillas personalizadas y duplicado de archivos
--   - Persistencia incremental Yjs (append-only log + compactación)
--   - Bucket opcional de imágenes (solo cuando existe el esquema storage)
-- =============================================================================

-- 1. Áreas / carpetas en documentos y paneles
alter table public.documents
  add column area text not null default '' check (char_length(area) <= 40);

create index documents_area_idx on public.documents (area);

create or replace function public.set_document_area(
  p_document_id uuid,
  p_area text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_role public.document_role;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select m.role into v_role
  from public.document_members m
  where m.document_id = p_document_id and m.user_id = v_user;

  if v_role is null or v_role = 'viewer' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.documents
  set area = left(trim(coalesce(p_area, '')), 40),
      updated_at = now()
  where id = p_document_id;
end;
$$;

revoke execute on function public.set_document_area(uuid, text) from public, anon;
grant execute on function public.set_document_area(uuid, text) to authenticated;

-- 2. Favoritos por usuario
create table public.document_favorites (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, document_id)
);
create index document_favorites_user_idx on public.document_favorites (user_id);

revoke all on public.document_favorites from anon, authenticated;
grant all on public.document_favorites to service_role;
grant select, insert, delete on public.document_favorites to authenticated;

alter table public.document_favorites enable row level security;

create policy "favorites_select_own" on public.document_favorites
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "favorites_insert_own" on public.document_favorites
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.document_role_for(document_id) is not null
  );

create policy "favorites_delete_own" on public.document_favorites
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- 3. Persistencia incremental de updates Yjs (append-only + compactación)
create table public.document_updates (
  id          bigserial primary key,
  document_id uuid not null references public.documents (id) on delete cascade,
  update_data bytea not null,
  created_at  timestamptz not null default now()
);
create index document_updates_doc_id_idx on public.document_updates (document_id, id);

revoke all on public.document_updates from anon, authenticated;
grant all on public.document_updates to service_role;
grant usage, select on sequence public.document_updates_id_seq to service_role;

alter table public.document_updates enable row level security;
-- Sin políticas para authenticated/anon: solo service_role accede a updates binarios.

create or replace function public.append_document_update(
  p_document_id uuid,
  p_update bytea
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if not exists (select 1 from public.documents where id = p_document_id) then
    return null;
  end if;

  insert into public.document_updates (document_id, update_data)
  values (p_document_id, p_update)
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.compact_document_snapshot(
  p_document_id uuid,
  p_state bytea,
  p_title text,
  p_preview text,
  p_max_update_id bigint default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.documents
  set title = left(trim(coalesce(p_title, '')), 200),
      content_preview = left(coalesce(p_preview, ''), 400),
      updated_at = now()
  where id = p_document_id;

  if not found then
    return false;
  end if;

  insert into public.document_states (document_id, state, updated_at)
  values (p_document_id, p_state, now())
  on conflict (document_id) do update
    set state = excluded.state,
        updated_at = excluded.updated_at;

  if p_max_update_id is not null then
    delete from public.document_updates
    where document_id = p_document_id and id <= p_max_update_id;
  end if;

  return true;
end;
$$;

revoke execute on function public.append_document_update(uuid, bytea) from public, anon, authenticated;
grant execute on function public.append_document_update(uuid, bytea) to service_role;
revoke execute on function public.compact_document_snapshot(uuid, bytea, text, text, bigint) from public, anon, authenticated;
grant execute on function public.compact_document_snapshot(uuid, bytea, text, text, bigint) to service_role;

-- 4. Historial de versiones y auditoría (snapshots)
create table public.document_snapshots (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  label       text not null default '' check (char_length(label) <= 120),
  title       text not null default '' check (char_length(title) <= 200),
  preview     text not null default '' check (char_length(preview) <= 400),
  state       bytea not null,
  created_by  uuid references public.profiles (id) on delete set null,
  kind        text not null default 'manual' check (kind in ('manual', 'auto', 'restore')),
  created_at  timestamptz not null default now()
);
create index document_snapshots_doc_created_idx
  on public.document_snapshots (document_id, created_at desc);

revoke all on public.document_snapshots from anon, authenticated;
grant all on public.document_snapshots to service_role;
-- Los clientes solo ven metadatos de la versión, nunca el bytea interno.
grant select (id, document_id, label, title, preview, created_by, kind, created_at)
  on public.document_snapshots to authenticated;

alter table public.document_snapshots enable row level security;

create policy "snapshots_select_members" on public.document_snapshots
  for select to authenticated
  using (public.document_role_for(document_id) is not null);

create or replace function public.create_document_snapshot(
  p_document_id uuid,
  p_label text default '',
  p_kind text default 'manual'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_role  public.document_role;
  v_title text;
  v_prev  text;
  v_state bytea;
  v_id    uuid;
  v_kind  text := case when p_kind in ('manual', 'auto', 'restore') then p_kind else 'manual' end;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select m.role into v_role
  from public.document_members m
  where m.document_id = p_document_id and m.user_id = v_user;

  if v_role is null or v_role = 'viewer' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select d.title, d.content_preview, s.state
  into v_title, v_prev, v_state
  from public.documents d
  left join public.document_states s on s.document_id = d.id
  where d.id = p_document_id;

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_state is null then
    raise exception 'empty_document' using errcode = '22023';
  end if;

  insert into public.document_snapshots (document_id, label, title, preview, state, created_by, kind)
  values (
    p_document_id,
    left(trim(coalesce(p_label, '')), 120),
    coalesce(v_title, ''),
    coalesce(v_prev, ''),
    v_state,
    v_user,
    v_kind
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.restore_document_snapshot(
  p_document_id uuid,
  p_snapshot_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user     uuid := (select auth.uid());
  v_role     public.document_role;
  v_cur_t    text;
  v_cur_p    text;
  v_cur_s    bytea;
  v_target_t text;
  v_target_p text;
  v_target_s bytea;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select m.role into v_role
  from public.document_members m
  where m.document_id = p_document_id and m.user_id = v_user;

  if v_role is null or v_role = 'viewer' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select title, preview, state
  into v_target_t, v_target_p, v_target_s
  from public.document_snapshots
  where id = p_snapshot_id and document_id = p_document_id;

  if not found then
    return false;
  end if;

  -- Respalda el estado previo antes de restaurar
  select d.title, d.content_preview, s.state
  into v_cur_t, v_cur_p, v_cur_s
  from public.documents d
  left join public.document_states s on s.document_id = d.id
  where d.id = p_document_id;

  if v_cur_s is not null then
    insert into public.document_snapshots (document_id, label, title, preview, state, created_by, kind)
    values (
      p_document_id,
      'Respaldo previo a restauración',
      coalesce(v_cur_t, ''),
      coalesce(v_cur_p, ''),
      v_cur_s,
      v_user,
      'restore'
    );
  end if;

  insert into public.document_states (document_id, state, updated_at)
  values (p_document_id, v_target_s, now())
  on conflict (document_id) do update
    set state = excluded.state,
        updated_at = excluded.updated_at;

  delete from public.document_updates where document_id = p_document_id;

  update public.documents
  set title = left(coalesce(v_target_t, ''), 200),
      content_preview = left(coalesce(v_target_p, ''), 400),
      updated_at = now()
  where id = p_document_id;

  return true;
end;
$$;

revoke execute on function public.create_document_snapshot(uuid, text, text) from public, anon;
grant execute on function public.create_document_snapshot(uuid, text, text) to authenticated;
revoke execute on function public.restore_document_snapshot(uuid, uuid) from public, anon;
grant execute on function public.restore_document_snapshot(uuid, uuid) to authenticated;

-- 5. Comentarios en hilo y @menciones
create table public.document_comments (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  parent_id   uuid references public.document_comments (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  target_ref  text not null default '' check (char_length(target_ref) <= 80),
  body        text not null check (char_length(trim(body)) between 1 and 2000),
  mentions    uuid[] not null default '{}',
  resolved    boolean not null default false,
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index document_comments_doc_created_idx
  on public.document_comments (document_id, created_at asc);

revoke all on public.document_comments from anon, authenticated;
grant all on public.document_comments to service_role;
grant select, insert (document_id, parent_id, author_id, target_ref, body, mentions),
      update (body, resolved, resolved_by, updated_at), delete
  on public.document_comments to authenticated;

alter table public.document_comments enable row level security;

create policy "comments_select_members" on public.document_comments
  for select to authenticated
  using (public.document_role_for(document_id) is not null);

create policy "comments_insert_members" on public.document_comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.document_role_for(document_id) is not null
  );

create policy "comments_update_author_or_editor" on public.document_comments
  for update to authenticated
  using (
    author_id = (select auth.uid())
    or public.document_role_for(document_id) in ('owner', 'editor')
  )
  with check (
    public.document_role_for(document_id) is not null
  );

create policy "comments_delete_author_or_owner" on public.document_comments
  for delete to authenticated
  using (
    author_id = (select auth.uid())
    or public.document_role_for(document_id) = 'owner'
  );

-- 6. Plantillas personalizadas y duplicado de archivos
create table public.workspace_templates (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 80),
  subtitle    text not null default '' check (char_length(subtitle) <= 180),
  kind        public.document_kind not null default 'document',
  area        text not null default '' check (char_length(area) <= 40),
  state       bytea not null,
  is_shared   boolean not null default false,
  created_at  timestamptz not null default now()
);
create index workspace_templates_owner_idx on public.workspace_templates (owner_id);

revoke all on public.workspace_templates from anon, authenticated;
grant all on public.workspace_templates to service_role;
grant select (id, owner_id, name, subtitle, kind, area, is_shared, created_at), delete
  on public.workspace_templates to authenticated;

alter table public.workspace_templates enable row level security;

create policy "templates_select_own_or_shared" on public.workspace_templates
  for select to authenticated
  using (owner_id = (select auth.uid()) or is_shared = true);

create policy "templates_delete_own" on public.workspace_templates
  for delete to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.duplicate_document(
  p_document_id uuid,
  p_title text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := (select auth.uid());
  v_doc     public.documents%rowtype;
  v_state   bytea;
  v_new_id  uuid;
  v_title   text;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.document_members
    where document_id = p_document_id and user_id = v_user
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_doc from public.documents where id = p_document_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select state into v_state from public.document_states where document_id = p_document_id;

  v_title := nullif(trim(coalesce(p_title, '')), '');
  if v_title is null then
    v_title := left(coalesce(nullif(v_doc.title, ''), 'Archivo') || ' (copia)', 200);
  end if;

  insert into public.documents (owner_id, title, content_preview, kind, template_id, area)
  values (v_user, left(v_title, 200), v_doc.content_preview, v_doc.kind, v_doc.template_id, v_doc.area)
  returning id into v_new_id;

  insert into public.document_members (document_id, user_id, role)
  values (v_new_id, v_user, 'owner');

  if v_state is not null then
    insert into public.document_states (document_id, state, updated_at)
    values (v_new_id, v_state, now());
  end if;

  return v_new_id;
end;
$$;

create or replace function public.save_as_template(
  p_document_id uuid,
  p_name text,
  p_subtitle text default '',
  p_shared boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_doc   public.documents%rowtype;
  v_state bytea;
  v_id    uuid;
  v_name  text := left(trim(coalesce(p_name, '')), 80);
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if v_name = '' then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.document_members
    where document_id = p_document_id and user_id = v_user
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_doc from public.documents where id = p_document_id;
  select state into v_state from public.document_states where document_id = p_document_id;

  if not found or v_state is null then
    raise exception 'empty_document' using errcode = '22023';
  end if;

  insert into public.workspace_templates (owner_id, name, subtitle, kind, area, state, is_shared)
  values (
    v_user,
    v_name,
    left(trim(coalesce(p_subtitle, '')), 180),
    v_doc.kind,
    v_doc.area,
    v_state,
    coalesce(p_shared, false)
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.create_document_from_template(
  p_template_id uuid,
  p_title text default '',
  p_area text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid := (select auth.uid());
  v_tpl    public.workspace_templates%rowtype;
  v_new_id uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_tpl
  from public.workspace_templates
  where id = p_template_id and (owner_id = v_user or is_shared = true);

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  insert into public.documents (owner_id, title, kind, area)
  values (
    v_user,
    left(coalesce(nullif(trim(p_title), ''), v_tpl.name), 200),
    v_tpl.kind,
    left(coalesce(nullif(trim(p_area), ''), v_tpl.area), 40)
  )
  returning id into v_new_id;

  insert into public.document_members (document_id, user_id, role)
  values (v_new_id, v_user, 'owner');

  insert into public.document_states (document_id, state, updated_at)
  values (v_new_id, v_tpl.state, now());

  return v_new_id;
end;
$$;

revoke execute on function public.duplicate_document(uuid, text) from public, anon;
grant execute on function public.duplicate_document(uuid, text) to authenticated;
revoke execute on function public.save_as_template(uuid, text, text, boolean) from public, anon;
grant execute on function public.save_as_template(uuid, text, text, boolean) to authenticated;
revoke execute on function public.create_document_from_template(uuid, text, text) from public, anon;
grant execute on function public.create_document_from_template(uuid, text, text) to authenticated;

-- 7. Realtime para comentarios, historial y favoritos
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.document_comments, public.document_snapshots;
  end if;
end;
$$;

-- 8. Bucket opcional de Storage para imágenes en documentos (solo en Supabase real)
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'document-assets',
      'document-assets',
      true,
      5242880,
      array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    )
    on conflict (id) do nothing;
  end if;
end;
$$;
