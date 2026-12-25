-- =============================================================================
-- Paneles colaborativos (kind = 'board'), plantillas e invitaciones diferidas
-- =============================================================================

-- 1. Tipo de recurso: documento editorial o panel compartido
create type public.document_kind as enum ('document', 'board');

alter table public.documents
  add column kind public.document_kind not null default 'document',
  add column template_id text check (template_id is null or char_length(template_id) <= 40);

create index documents_kind_idx on public.documents (kind);

-- 2. Invitaciones pendientes para correos que aún no tienen cuenta registrada
create table public.document_invites (
  document_id uuid not null references public.documents (id) on delete cascade,
  email       text not null check (
    email = lower(trim(email))
    and position('@' in email) > 1
    and char_length(email) between 3 and 320
  ),
  role        public.document_role not null check (role in ('editor', 'viewer')),
  invited_by  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (document_id, email)
);
create index document_invites_email_idx on public.document_invites (email);

revoke all on public.document_invites from anon, authenticated;
grant all on public.document_invites to service_role;
grant select, update (role), delete on public.document_invites to authenticated;

alter table public.document_invites enable row level security;

create policy "invites_select_members" on public.document_invites
  for select to authenticated
  using (public.document_role_for(document_id) is not null);

create policy "invites_update_owner" on public.document_invites
  for update to authenticated
  using (public.document_role_for(document_id) = 'owner')
  with check (role in ('editor', 'viewer'));

create policy "invites_delete_owner" on public.document_invites
  for delete to authenticated
  using (public.document_role_for(document_id) = 'owner');

-- 3. Al registrarse un nuevo usuario, materializa automáticamente sus invitaciones
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  palette text[] := array[
    '#1b4d89', '#c2451f', '#0f766e', '#b45309', '#be123c', '#0369a1',
    '#15803d', '#9a3412', '#1d4ed8', '#047857', '#a16207', '#b91c1c'
  ];
  v_name  text;
  v_email text := lower(trim(coalesce(new.email, '')));
begin
  v_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  if v_name is null then
    v_name := split_part(coalesce(nullif(new.email, ''), 'Invitado'), '@', 1);
  end if;

  insert into public.profiles (id, email, display_name, color)
  values (
    new.id,
    coalesce(new.email, ''),
    left(v_name, 80),
    palette[1 + floor(random() * array_length(palette, 1))::int]
  );

  if v_email <> '' then
    insert into public.document_members (document_id, user_id, role)
    select di.document_id, new.id, di.role
    from public.document_invites di
    where di.email = v_email
    on conflict on constraint document_members_pkey do nothing;

    delete from public.document_invites
    where email = v_email;
  end if;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 4. Actualizar create_document para aceptar tipo (document | board) y plantilla
drop function public.create_document(text);

create function public.create_document(
  p_title text default '',
  p_kind public.document_kind default 'document',
  p_template_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id   uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  insert into public.documents (owner_id, title, kind, template_id)
  values (
    v_user,
    left(trim(coalesce(p_title, '')), 200),
    coalesce(p_kind, 'document'),
    nullif(left(trim(coalesce(p_template_id, '')), 40), '')
  )
  returning id into v_id;

  insert into public.document_members (document_id, user_id, role)
  values (v_id, v_user, 'owner');

  return v_id;
end;
$$;

revoke execute on function public.create_document(text, public.document_kind, text) from public, anon;
grant execute on function public.create_document(text, public.document_kind, text) to authenticated;

-- 5. Actualizar open_document para devolver kind y template_id
drop function public.open_document(uuid);

create function public.open_document(p_document_id uuid)
returns table (
  id          uuid,
  title       text,
  owner_id    uuid,
  link_access public.link_access,
  role        public.document_role,
  kind        public.document_kind,
  template_id text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_role public.document_role;
  v_link public.link_access;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select m.role into v_role
  from public.document_members m
  where m.document_id = p_document_id and m.user_id = v_user;

  if v_role is null then
    select d.link_access into v_link from public.documents d where d.id = p_document_id;
    if v_link is null or v_link = 'none' then
      return;
    end if;
    v_role := case v_link when 'edit' then 'editor' else 'viewer' end;
    insert into public.document_members (document_id, user_id, role)
    values (p_document_id, v_user, v_role)
    on conflict on constraint document_members_pkey do nothing;
  end if;

  return query
    select d.id, d.title, d.owner_id, d.link_access, v_role, d.kind, d.template_id
    from public.documents d
    where d.id = p_document_id;
end;
$$;

revoke execute on function public.open_document(uuid) from public, anon;
grant execute on function public.open_document(uuid) to authenticated;

-- 6. Invitar por email: si ya tiene cuenta lo añade al instante; si no, guarda
--    una invitación pendiente que se activa automáticamente cuando se registre.
create or replace function public.invite_document_member(
  p_document_id uuid,
  p_email text,
  p_role public.document_role
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := (select auth.uid());
  v_email      text := lower(trim(coalesce(p_email, '')));
  v_self_email text;
  v_target     uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.document_members m
    where m.document_id = p_document_id and m.user_id = v_user and m.role = 'owner'
  ) then
    raise exception 'not_owner' using errcode = '42501';
  end if;

  if p_role not in ('editor', 'viewer') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  if position('@' in v_email) <= 1 or char_length(v_email) > 320 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  select lower(trim(p.email)) into v_self_email
  from public.profiles p
  where p.id = v_user;

  if v_self_email = v_email then
    raise exception 'cannot_invite_self' using errcode = '22023';
  end if;

  select p.id into v_target
  from public.profiles p
  where lower(p.email) = v_email
  limit 1;

  if v_target is not null then
    if v_target = v_user then
      raise exception 'cannot_invite_self' using errcode = '22023';
    end if;

    insert into public.document_members (document_id, user_id, role)
    values (p_document_id, v_target, p_role)
    on conflict on constraint document_members_pkey
      do update set role = excluded.role
      where public.document_members.role <> 'owner';

    delete from public.document_invites
    where document_id = p_document_id and email = v_email;

    return 'added';
  end if;

  insert into public.document_invites (document_id, email, role, invited_by)
  values (p_document_id, v_email, p_role, v_user)
  on conflict on constraint document_invites_pkey
    do update set
      role = excluded.role,
      invited_by = excluded.invited_by,
      created_at = now();

  return 'pending';
end;
$$;

revoke execute on function public.invite_document_member(uuid, text, public.document_role) from public, anon;
grant execute on function public.invite_document_member(uuid, text, public.document_role) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.document_invites;
  end if;
end;
$$;
