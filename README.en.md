# Tinta

[Open the live site](https://tinta-docs.vercel.app/demo) · [Documentación en español](README.md) · [Portfolio](https://andres-dlt.github.io/?lang=en)

Try concurrent writing in a collaborative editor without creating an account.

## Try it

Type a short sentence in the demo room. Activate the simulated collaborator and keep typing while it edits. Observe which changes survive. Use sample text only.

## How it works

Yjs merges updates to a shared document instead of replacing the whole page on every keystroke. The demo makes concurrent edits visible to one visitor. The WebSocket server and room code show how the hosted app coordinates separate clients.

## Automatic deployment on Render

Each push to `main` triggers a Render deployment of the collaboration server. The [deployment check](.github/workflows/verify-render.yml) compares the full `X-Deploy-Commit` header on the [health endpoint](https://tinta-collab.onrender.com/health) with the Git revision. Vercel hosts the web app separately. Check database migrations and test two editing sessions when changing persistence.

## Verify locally

Run `npm ci` and `npm test` for the server, policy and contrast checks. These tests run without Supabase. Use two authenticated clients in a separate development environment to evaluate actual access permissions across sessions.

## Read the source

- [`server/collab-server.ts`](server/collab-server.ts)
- [`server/room.ts`](server/room.ts)
- [`tests/`](tests/)
