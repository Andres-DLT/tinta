/**
 * Pruebas de las políticas RLS y de los permisos de las migraciones de Supabase.
 * Corren contra un PostgreSQL embebido (PGlite) con un esqueleto mínimo de lo que
 * Supabase aporta: los roles anon/authenticated/service_role, auth.users y auth.uid().
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = path.join(import.meta.dirname, "..", "supabase", "migrations");

const SUPABASE_SKELETON = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`;

const ALICE = "00000000-0000-4000-8000-00000000000a";
const BOB = "00000000-0000-4000-8000-00000000000b";
const CAROL = "00000000-0000-4000-8000-00000000000c";

let db: PGlite;

/** Ejecuta `fn` como un usuario de la app (rol authenticated) o como anónimo. */
async function as<T>(user: string | null, fn: (q: PGlite["query"]) => Promise<T>): Promise<T> {
  await db.exec(user ? `set role authenticated; set request.jwt.claim.sub = '${user}';` : `set role anon; reset request.jwt.claim.sub;`);
  try {
    return await fn(db.query.bind(db));
  } finally {
    await db.exec("reset role; reset request.jwt.claim.sub;");
  }
}

async function rejects(promise: Promise<unknown>, pattern: RegExp) {
  await assert.rejects(promise, (err: Error) => pattern.test(err.message));
}

let aliceDoc: string;

before(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_SKELETON);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ALICE}', 'alice@example.com', '{"display_name":"Alice"}'),
      ('${BOB}',   'bob@example.com',   '{}'),
      ('${CAROL}', 'carol@example.com', '{}');
  `);
  aliceDoc = await as(ALICE, async (q) => {
    const { rows } = await q<{ id: string }>("select public.create_document('Plan de Alice') as id");
    return rows[0].id;
  });
});

after(async () => {
  await db?.close();
});

describe("perfiles", () => {
  it("el registro crea el perfil con nombre y color", async () => {
    const { rows } = await db.query<{ display_name: string; color: string }>(
      `select display_name, color from public.profiles where id in ('${ALICE}', '${BOB}') order by email`,
    );
    assert.equal(rows[0].display_name, "Alice");
    assert.equal(rows[1].display_name, "bob");
    for (const r of rows) assert.match(r.color, /^#[0-9a-f]{6}$/i);
  });

  it("un usuario solo ve su perfil y el de quien comparte documentos con él", async () => {
    const seen = await as(BOB, (q) => q<{ id: string }>("select id from public.profiles"));
    assert.deepEqual(seen.rows.map((r) => r.id), [BOB]);
  });

  it("no se puede cambiar el email propio ni el perfil ajeno", async () => {
    await rejects(as(BOB, (q) => q("update public.profiles set email = 'x@x.com' where id = $1", [BOB])), /permission denied/);
    const res = await as(BOB, (q) => q("update public.profiles set display_name = 'hack' where id = $1", [ALICE]));
    assert.equal(res.affectedRows, 0);
  });
});

describe("documentos", () => {
  it("solo los miembros ven el documento", async () => {
    const mine = await as(ALICE, (q) => q("select id from public.documents"));
    const other = await as(BOB, (q) => q("select id from public.documents"));
    assert.equal(mine.rows.length, 1);
    assert.equal(other.rows.length, 0);
  });

  it("un anónimo no puede crear documentos ni leer tablas", async () => {
    await rejects(as(null, (q) => q("select public.create_document('x')")), /permission denied/);
    await rejects(as(null, (q) => q("select * from public.documents")), /permission denied/);
  });

  it("el título no se cambia directamente: solo el servidor lo guarda", async () => {
    await rejects(as(ALICE, (q) => q("update public.documents set title = 'x' where id = $1", [aliceDoc])), /permission denied/);
    await rejects(
      as(ALICE, (q) => q("select public.save_document_snapshot($1, '\\x00'::bytea, 't', 'p')", [aliceDoc])),
      /permission denied/,
    );
  });

  it("nadie fuera del servidor lee el contenido binario", async () => {
    await rejects(as(ALICE, (q) => q("select * from public.document_states")), /permission denied/);
  });

  it("un no propietario no cambia el acceso por enlace ni borra", async () => {
    const upd = await as(BOB, (q) => q("update public.documents set link_access = 'edit' where id = $1", [aliceDoc]));
    const del = await as(BOB, (q) => q("delete from public.documents where id = $1", [aliceDoc]));
    assert.equal(upd.affectedRows, 0);
    assert.equal(del.affectedRows, 0);
  });
});

describe("compartir", () => {
  it("sin acceso por enlace, abrir un documento ajeno no devuelve nada", async () => {
    const res = await as(BOB, (q) => q("select * from public.open_document($1)", [aliceDoc]));
    assert.equal(res.rows.length, 0);
  });

  it("con enlace de lectura, abrirlo añade al usuario como lector", async () => {
    await as(ALICE, (q) => q("update public.documents set link_access = 'view' where id = $1", [aliceDoc]));
    const res = await as(BOB, (q) => q<{ role: string }>("select role from public.open_document($1)", [aliceDoc]));
    assert.equal(res.rows[0].role, "viewer");
    const peers = await as(BOB, (q) => q<{ id: string }>("select id from public.profiles order by email"));
    assert.deepEqual(peers.rows.map((r) => r.id), [ALICE, BOB]);
  });

  it("un lector no puede ascenderse ni invitar", async () => {
    const res = await as(BOB, (q) =>
      q("update public.document_members set role = 'editor' where document_id = $1 and user_id = $2", [aliceDoc, BOB]),
    );
    assert.equal(res.affectedRows, 0);
    await rejects(
      as(BOB, (q) => q("select public.add_document_member($1, 'carol@example.com', 'editor')", [aliceDoc])),
      /not_owner/,
    );
  });

  it("el propietario invita por email; un email desconocido da 404", async () => {
    await as(ALICE, (q) => q("select public.add_document_member($1, 'CAROL@example.com', 'editor')", [aliceDoc]));
    const role = await db.query<{ role: string }>(
      "select role from public.document_members where document_id = $1 and user_id = $2",
      [aliceDoc, CAROL],
    );
    assert.equal(role.rows[0].role, "editor");
    await rejects(as(ALICE, (q) => q("select public.add_document_member($1, 'nadie@example.com', 'viewer')", [aliceDoc])), /user_not_found/);
    await rejects(as(ALICE, (q) => q("select public.add_document_member($1, 'alice@example.com', 'viewer')", [aliceDoc])), /cannot_invite_self/);
  });

  it("nadie puede convertirse en propietario ni quitar al propietario", async () => {
    await rejects(
      as(ALICE, (q) => q("select public.add_document_member($1, 'bob@example.com', 'owner')", [aliceDoc])),
      /invalid_role/,
    );
    const promote = await as(ALICE, (q) =>
      q("update public.document_members set role = 'owner' where document_id = $1 and user_id = $2", [aliceDoc, BOB]).catch(
        (e: Error) => ({ affectedRows: 0, error: e.message }),
      ),
    );
    assert.equal(promote.affectedRows, 0);
    const removeOwner = await as(ALICE, (q) =>
      q("delete from public.document_members where document_id = $1 and user_id = $2", [aliceDoc, ALICE]),
    );
    assert.equal(removeOwner.affectedRows, 0);
  });

  it("un miembro puede abandonar el documento", async () => {
    const res = await as(CAROL, (q) =>
      q("delete from public.document_members where document_id = $1 and user_id = $2", [aliceDoc, CAROL]),
    );
    assert.equal(res.affectedRows, 1);
  });

  it("permite crear paneles con plantilla e invitar correos aún no registrados", async () => {
    const boardId = await as(ALICE, async (q) => {
      const { rows } = await q<{ id: string }>(
        "select public.create_document('Panel Finanzas', 'board', 'project-board') as id",
      );
      return rows[0].id;
    });

    const opened = await as(ALICE, (q) =>
      q<{ kind: string; template_id: string }>("select kind, template_id from public.open_document($1)", [boardId]),
    );
    assert.equal(opened.rows[0].kind, "board");
    assert.equal(opened.rows[0].template_id, "project-board");

    // Invitación diferida a un correo sin cuenta todavía
    const statusRes = await as(ALICE, (q) =>
      q<{ status: string }>(
        "select public.invite_document_member($1, 'Nuevo@Empresa.com', 'editor') as status",
        [boardId],
      ),
    );
    assert.equal(statusRes.rows[0].status, "pending");

    // Un usuario ajeno sin acceso al panel no puede ver las invitaciones pendientes
    const outsiderInvites = await as(CAROL, (q) =>
      q("select email from public.document_invites where document_id = $1", [boardId]),
    );
    assert.equal(outsiderInvites.rows.length, 0);

    // Cuando la persona invitada se registra, recibe acceso automático y se limpia la invitación
    const DANA = "00000000-0000-4000-8000-00000000000d";
    await db.exec(`
      insert into auth.users (id, email, raw_user_meta_data)
      values ('${DANA}', 'nuevo@empresa.com', '{"display_name":"Dana"}');
    `);

    const danaOpen = await as(DANA, (q) =>
      q<{ role: string; kind: string }>("select role, kind from public.open_document($1)", [boardId]),
    );
    assert.equal(danaOpen.rows[0].role, "editor");
    assert.equal(danaOpen.rows[0].kind, "board");

    const remaining = await as(ALICE, (q) =>
      q("select email from public.document_invites where document_id = $1", [boardId]),
    );
    assert.equal(remaining.rows.length, 0);
  });
});

describe("evolución corporativa (áreas, favoritos, historial, comentarios, plantillas y log incremental)", () => {
  it("protege updates binarios, permite áreas/favoritos/comentarios/snapshots y duplicado", async () => {
    const id = await as(ALICE, async (q) => {
      const { rows } = await q<{ id: string }>(
        "select public.create_document('Propuesta Operativa', 'document', null) as id",
      );
      return rows[0].id;
    });

    // Área / carpeta
    await as(ALICE, (q) => q("select public.set_document_area($1, 'Operaciones')", [id]));
    const docRow = await as(ALICE, (q) =>
      q<{ area: string }>("select area from public.documents where id = $1", [id]),
    );
    assert.equal(docRow.rows[0].area, "Operaciones");

    // Un extraño no puede cambiar el área ni marcar favorito
    await assert.rejects(() =>
      as(CAROL, (q) => q("select public.set_document_area($1, 'Hack')", [id])),
    );
    await assert.rejects(() =>
      as(CAROL, (q) =>
        q("insert into public.document_favorites (user_id, document_id) values ($1, $2)", [CAROL, id]),
      ),
    );

    // Favorito propio
    await as(ALICE, (q) =>
      q("insert into public.document_favorites (user_id, document_id) values ($1, $2)", [ALICE, id]),
    );

    // Persistencia incremental: service_role añade y compacta; authenticated no accede
    await assert.rejects(() =>
      as(ALICE, (q) => q("select * from public.document_updates where document_id = $1", [id])),
    );
    const updRes = await db.query<{ id: string }>(
      "select public.append_document_update($1, '\\x0102'::bytea) as id",
      [id],
    );
    const maxId = Number(updRes.rows[0].id);
    assert.ok(maxId > 0);
    await db.query(
      "select public.compact_document_snapshot($1, '\\x0a0b'::bytea, 'Propuesta v1', 'Resumen v1', $2)",
      [id, maxId],
    );
    const leftUpdates = await db.query(
      "select count(*)::int as c from public.document_updates where document_id = $1",
      [id],
    );
    assert.equal((leftUpdates.rows[0] as { c: number }).c, 0);

    // Snapshot manual + restauración
    const snapRes = await as(ALICE, (q) =>
      q<{ id: string }>(
        "select public.create_document_snapshot($1, 'Versión inicial', 'manual') as id",
        [id],
      ),
    );
    const snapId = snapRes.rows[0].id;
    const restored = await as(ALICE, (q) =>
      q<{ ok: boolean }>("select public.restore_document_snapshot($1, $2) as ok", [id, snapId]),
    );
    assert.equal(restored.rows[0].ok, true);

    // Comentarios visibles solo para miembros
    await as(ALICE, (q) =>
      q(
        "insert into public.document_comments (document_id, author_id, body) values ($1, $2, 'Revisar cifras')",
        [id, ALICE],
      ),
    );
    const carolComments = await as(CAROL, (q) =>
      q("select id from public.document_comments where document_id = $1", [id]),
    );
    assert.equal(carolComments.rows.length, 0);

    // Duplicado y plantilla personalizada compartida
    const dupRes = await as(ALICE, (q) =>
      q<{ id: string }>("select public.duplicate_document($1, 'Propuesta Copia') as id", [id]),
    );
    assert.ok(dupRes.rows[0].id);

    const tplRes = await as(ALICE, (q) =>
      q<{ id: string }>(
        "select public.save_as_template($1, 'Plantilla Operativa', 'Base del área', true) as id",
        [id],
      ),
    );
    const fromTpl = await as(BOB, (q) =>
      q<{ id: string }>(
        "select public.create_document_from_template($1, 'Desde plantilla', 'Finanzas') as id",
        [tplRes.rows[0].id],
      ),
    );
    assert.ok(fromTpl.rows[0].id);
  });
});
