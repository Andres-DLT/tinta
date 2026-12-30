# Tinta — notas colaborativas en tiempo real

**[Entrar a la sala sin registro](https://tinta-docs.vercel.app/demo)** · [Ficha en el portafolio](https://andres-dlt.github.io/?lang=es&q=tinta) · [English guide](README.en.md)

Escribe una frase y activa el colega simulado. Yjs combina cambios concurrentes sobre una misma estructura de datos, de modo que una edición no reemplaza todo el documento de la otra persona. La sala permite observarlo sin invitar a nadie.

[Código](#guía-del-código) · [Inicio local](#puesta-en-marcha) · [Scripts](#scripts) · [Limitaciones y siguientes pasos](#limitaciones-y-siguientes-pasos)

¿Qué ocurre si dos personas editan el mismo párrafo mientras una tercera solo puede leerlo? Tinta es un editor de texto enriquecido que reúne tres problemas distintos en un solo documento. **Yjs** combina las ediciones, el **servidor WebSocket** decide quién puede escribir y **PostgreSQL** conserva el último estado guardado.

[Abrir Tinta](https://tinta-docs.vercel.app) · [Arquitectura](#arquitectura) · [Puesta en marcha](#puesta-en-marcha) · [Pruebas](tests/)

> La demo usa planes gratuitos. Si nadie la ha usado en los últimos 15 minutos, el servidor de tiempo real tarda alrededor de un minuto en despertar y verás «Conectando…».

![Editor con varias personas](docs/screenshots/editor.png)

| Vista de un lector (solo lectura, con el cursor de otra persona) | Compartir |
|---|---|
| ![Lector](docs/screenshots/lector.png) | ![Compartir](docs/screenshots/compartir.png) |

## Despliegue automático en Render

Cada envío a `main` activa el despliegue del servidor de colaboración en Render. La [verificación](.github/workflows/verify-render.yml) consulta la [ruta de salud](https://tinta-collab.onrender.com/health) y compara `X-Deploy-Commit` con el identificador completo de GitHub. La web se publica por separado en Vercel. Cuando cambie el esquema de Supabase, aplica primero las migraciones compatibles y prueba después la edición entre dos sesiones.

## Guía del código

Para investigar una edición simultánea, revisa la conexión en [`server/collab-server.ts`](server/collab-server.ts), la sala en [`server/room.ts`](server/room.ts) y la persistencia en [`server/supabase-backend.ts`](server/supabase-backend.ts). Comprueba con dos sesiones que el permiso de lectura impide escribir.

### Comprobación práctica

Si el documento abre pero no se sincroniza, revisa por separado la web en el puerto 3000 y la conexión WebSocket en el 1234. Prueba con dos editores y luego cambia una sesión a lectura. Recarga para verificar que la última edición autorizada se guardó.

## Dos sesiones y un documento

1. Crea un documento en una ventana. En una sesión privada, inicia sesión con otra cuenta de prueba. Invítala como **lector** desde la primera ventana.
2. Escribe un título. Comprueba que la segunda ventana recibe el cambio y que el lector no puede modificar el texto.
3. Cambia el rol a **editor** y vuelve a abrir el documento si se cierra la conexión. Escribe en ambos extremos de una frase desde las dos sesiones.
4. Cuando ambas vistas coincidan, cierra las ventanas y vuelve a abrir el documento. Deben conservarse los dos aportes. Los cursores pertenecen a la sesión y desaparecen al desconectarse.

## Funcionalidades

- **Documentos y paneles compartidos en un mismo espacio:**
  - **Documentos editoriales:** títulos, negrita, cursiva, subrayado, tachado, resaltado (`<mark>`), código, enlaces validados con editor inline, listas, listas de tareas, citas, bloques de código, separadores, menú flotante al seleccionar texto, contador de palabras/lectura y deshacer/rehacer por autor.
  - **Paneles de seguimiento corporativo (`kind = 'board'`):** indicadores y metas con barra de avance, seguimiento de actividades conmutable entre **tablero por etapas personalizables** (con arrastrar y soltar) y **tabla ejecutiva**, avisos fijados, **decisiones/votaciones en vivo** y recursos vinculados.
  - **Plantillas de oficina listas para usar:** *Seguimiento de proyecto*, *Comité o junta semanal*, *Operación de área*, *Minuta de reunión* y *Propuesta ejecutiva*, sembradas de forma determinista en el servidor.
- **Edición simultánea sin conflictos.** Todo documento o panel es un CRDT ([Yjs](https://yjs.dev)): las ediciones concurrentes convergen al mismo resultado en todos los clientes.
- **Cursores, selecciones y presencia por tarjeta en vivo**, con el nombre y el color personalizable de cada persona.
- **Permisos e invitaciones diferidas:** propietario, editor y lector. Puedes invitar cualquier correo electrónico (incluso si aún no tiene cuenta: su acceso queda reservado en `document_invites` y se activa automáticamente al registrarse) o compartir mediante enlace.
- **Guardado automático + caché offline local (`IndexedDB`):** respaldo local en el navegador ante cortes de red o mientras despierta el servidor, con limpieza automática al cerrar sesión y protección `beforeunload`.
- **Exportación a Markdown (`.md`) e impresión limpia a PDF** tanto para documentos como para paneles.
- **Sala interactiva `/demo` sin registro:** prueba en 1 clic la colaboración CRDT entre pestañas o con un colega simulado en vivo.
- **Revalidación de permisos en caliente:** el servidor WebSocket escucha cambios en Supabase Realtime (con *polling* de respaldo) para aplicar cambios de rol o revocaciones al instante.
- **Sistema visual «Papel y Tinta»:** modo Claro, Oscuro y Automático con contraste AA verificado.

## Arquitectura

```mermaid
flowchart LR
  subgraph Navegador
    UI[Next.js + TipTap + Paneles] --- YD[(Y.Doc + IndexedDB)]
  end
  UI -- "HTTP / Server Actions<br/>(cookies de sesión)" --> NX[Next.js server]
  YD <-- "WebSocket binario<br/>Yjs + Sec-WebSocket-Protocol" --> WS[Servidor de colaboración<br/>Node + ws]
  NX -- "supabase-js (RLS)" --> SB[(Supabase<br/>Auth · Postgres · Realtime)]
  WS -- "service role:<br/>valida JWT, carga y guarda" --> SB
  UI -. "Realtime (panel)" .-> SB
  WS -. "Realtime (permisos)" .-> SB
```

1. **Next.js** sirve la UI, la sala pública `/demo`, el login (Supabase Auth con cookies vía `@supabase/ssr`) y las operaciones de metadatos protegidas por RLS.
2. Al abrir un documento o panel, el navegador conecta por WebSocket a `ws://…/<documentId>` enviando el token en la cabecera `Sec-WebSocket-Protocol` (sin exponer el JWT en la URL ni en logs de proxies).
3. El **servidor de colaboración** (`server/`):
   - valida el JWT de Supabase, comprueba la pertenencia e impone límites de memoria, conexiones y tasa de mensajes (`4401`, `4403`, `4404`, `4409`, `4429`);
   - carga metadatos y estado binario en una sola consulta, siembra títulos/plantillas iniciales de forma autoritativa y mantiene una *room* en memoria por archivo abierto;
   - impone la identidad real en la presencia (cursores y tarjetas activas) e ignora las escrituras de los lectores;
   - programa el guardado atómico del estado binario, el título y la vista previa en Postgres tras 1,5 segundos de inactividad o al llegar a 10 segundos de edición continua.

### Qué pasa si falla el guardado

Los clientes pueden ver la misma frase antes de que llegue a disco. Si Postgres falla, la sala conserva los cambios en memoria y reintenta con espera exponencial hasta un máximo de 60 segundos entre intentos. Aunque salga el último cliente, la sala pendiente se conserva hasta guardar o detectar que el documento se eliminó. **Si el proceso termina durante la interrupción, los cambios pendientes pueden perderse.**

| Responsabilidad | Implementación | Evidencia |
| --- | --- | --- |
| Conectar el editor y compartir presencia | [Next.js 16, TipTap 3 y Yjs](src/components/editor/use-collaboration.ts) | [Sincronización y permisos](tests/collab-server.test.ts) |
| Autorizar conexiones y conservar el estado de cada sala | [Node y ws](server/collab-server.ts) · [Ciclo de guardado](server/room.ts) | [Desconexión, fallos y reintentos](tests/collab-server.test.ts) |
| Aislar datos por usuario | [Supabase](server/supabase-backend.ts) · [Migraciones de Postgres](supabase/migrations/) | [Políticas RLS en PGlite](tests/rls.test.ts) |
| Explicar un fallo de acceso sin exponer detalles internos | [Mensajes de autenticación](src/lib/supabase/auth-error.ts) | [Credenciales y errores de red](tests/auth-error.test.ts) |

La interfaz usa Tailwind CSS 4. Supabase Realtime actualiza el panel de documentos mientras el protocolo de Yjs transporta las ediciones del texto.

### Modelo de datos (`supabase/migrations/`)

| Tabla | Contenido | Acceso de clientes |
|---|---|---|
| `profiles` | nombre, email y color del cursor (se crea al registrarse) | el propio perfil y los de tus colaboradores |
| `documents` | título, tipo (`document` \| `board`), plantilla, vista previa, acceso por enlace | miembros; solo el propietario cambia el acceso o borra |
| `document_members` | rol de cada usuario en cada archivo | miembros leen; el propietario gestiona |
| `document_invites` | invitaciones pendientes por correo antes del registro | miembros leen; solo el propietario actualiza o cancela |
| `document_states` | estado binario Yjs (`bytea`) | **ninguno**, solo el servidor WS (service role) |

Las altas pasan por funciones RPC que validan: `create_document`, `open_document` (añade al usuario si el archivo se comparte por enlace), `invite_document_member` (añade al instante o guarda invitación diferida) y `add_document_member`. El servidor usa `save_document_snapshot`, que guarda de forma atómica y solo puede ejecutarlo la service role.

## Puesta en marcha

Requisitos: **Node.js 22.x** y un proyecto de [Supabase](https://supabase.com) (el plan gratuito sirve).

### 1. Base de datos

En el dashboard de Supabase abre **SQL Editor** y ejecuta, en orden, cada archivo de `supabase/migrations/` (pega su contenido y pulsa *Run*).

> Con la CLI: `npx supabase init` (no toca la carpeta `migrations`), `npx supabase link --project-ref <ref>` y `npx supabase db push`.

### 2. Autenticación

En **Authentication → URL Configuration**:

- *Site URL*: `http://localhost:3000`
- *Redirect URLs*: añade `http://localhost:3000/auth/callback`

Para probar rápido en local puedes desactivar **Confirm email** en *Authentication → Sign In / Providers → Email*. Así el registro inicia sesión directamente.

### 3. Variables de entorno

```bash
cp .env.example .env.local
```

Rellena los valores con los de **Project Settings → API Keys**: la clave publicable para `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y la clave secreta para `SUPABASE_SECRET_KEY`. Las antiguas claves `anon` y `service_role` también sirven.

### 4. Arrancar

```bash
npm ci
npm run dev
```

Esto levanta a la vez la web en <http://localhost:3000> y el servidor de colaboración en `ws://localhost:1234`. También puedes arrancarlos por separado con `npm run dev:web` y `npm run dev:collab`.

Para verlo en acción, crea dos cuentas, abre un documento con la primera, invita a la segunda desde **Compartir** y ábrelo en otra ventana (o en una ventana de incógnito).

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | web + servidor WS en modo desarrollo |
| `npm run build` / `npm start` | build y arranque de producción de la web |
| `npm run start:collab` | servidor de colaboración en producción |
| `npm test` | tests del servidor WS, de las políticas RLS y de contraste (no necesitan Supabase) |
| `npm run lint` | ESLint |
| `npm run typecheck` | genera los tipos de rutas y ejecuta `tsc` |

Los tests (`tests/collab-server.test.ts`) conectan clientes Yjs reales al servidor y comprueban: sincronización, convergencia de ediciones concurrentes, que los lectores no pueden escribir, que la presencia no se puede suplantar, los códigos de cierre 4401/4403/4404, la revalidación de permisos (4409/4403), la persistencia y recarga, y el cierre al borrar un documento.

`tests/rls.test.ts` aplica las migraciones en un PostgreSQL embebido (PGlite) y comprueba las políticas RLS y los permisos: quién ve cada documento y perfil, que nadie fuera del servidor lea el estado binario, que solo el propietario cambie el acceso o invite, que nadie pueda volverse propietario y que un anónimo no toque nada. `tests/color.test.ts` comprueba que la etiqueta de cada cursor tenga contraste AA.

## Despliegue

La demo funciona íntegramente en planes gratuitos:

| Pieza | Servicio | Notas |
|---|---|---|
| Web (Next.js) | Vercel Hobby | se despliega sola en cada push a `main` |
| Servidor WebSocket | Render Free (`render.yaml`) | se duerme tras 15 min sin uso; la web lo despierta al cargar |
| Base de datos y auth | Supabase Free | se pausa tras 7 días sin actividad; se reactiva desde el dashboard |

En la demo la confirmación por email está desactivada. El email incluido en el plan gratuito de Supabase solo llega a los miembros del equipo del proyecto. Para exigir confirmación, configura un SMTP propio (p. ej. Resend) y vuelve a activar *Confirm email*.

Para desplegar tu propia copia:

- **Web (Next.js):** Vercel o cualquier hosting de Next. Configura las variables `NEXT_PUBLIC_*`, con `NEXT_PUBLIC_COLLAB_URL=wss://collab.tudominio.com`, y añade `https://tudominio.com/auth/callback` a las *Redirect URLs* de Supabase.
- **Servidor de colaboración:** necesita un proceso Node de larga duración con WebSockets (Railway, Render, Fly.io, un VPS…). Las funciones serverless de Vercel no sirven para esto.
  - Comando de arranque: `npm run start:collab`, que respeta la variable `PORT`.
  - Variables: `SUPABASE_URL` (o `NEXT_PUBLIC_SUPABASE_URL`), `SUPABASE_SECRET_KEY` y `COLLAB_ALLOWED_ORIGINS=https://tudominio.com`.
  - Comprueba `GET /health`. En Render, el campo `revision` identifica los primeros ocho caracteres del commit desplegado.
  - Ante `SIGTERM` intenta guardar los documentos antes de salir. Los clientes vuelven a conectarse automáticamente.

## Estructura

```
server/                     Servidor WebSocket de colaboración
  collab-server.ts          upgrade HTTP→WS, autorización, ciclo de vida de rooms, heartbeat
  room.ts                   Y.Doc + awareness + conexiones + guardado con debounce
  supabase-backend.ts       validación de JWT, permisos y persistencia en Supabase
  doc-text.ts               extrae título y vista previa del Y.Doc
src/
  proxy.ts                  refresca la sesión y protege /docs (antes "middleware")
  app/
    page.tsx                landing
    login/                  login y registro (Server Actions)
    auth/callback/          confirmación de email
    docs/                   panel de documentos (+ Supabase Realtime)
    docs/[id]/              página del editor
  components/editor/        editor colaborativo (TipTap + Yjs), barra, presencia, compartir
  lib/collab/protocol.ts    constantes compartidas cliente/servidor (códigos de cierre…)
  lib/supabase/             clientes de Supabase y tipos de la BD
supabase/migrations/        esquema, RLS y funciones
tests/                      tests del servidor WS, de RLS y de contraste
```

## Limitaciones y siguientes pasos

- **Una instancia del servidor WS.** Cada documento vive en la memoria de un proceso. El bus `server/room-bus.ts` deja lista la interfaz para escalar horizontalmente con pub/sub (p. ej. Redis o `y-redis`) si algún día se despliegan varias réplicas.
- **Migraciones SQL.** En producción conviene automatizar `supabase db push` desde CI antes del despliegue web cuando se agreguen nuevas migraciones.
- **Correos de invitación.** Se activan automáticamente al definir `RESEND_API_KEY` (y opcionalmente `INVITE_FROM_EMAIL`). Sin esa clave, las invitaciones diferidas siguen reservando el acceso en `document_invites`.

## Licencia

MIT © 2026 Andres De La Torre F. Consulta [LICENSE](LICENSE).
