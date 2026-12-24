# SceneHub — 3D asset workspace

SceneHub is a web workspace for importing, previewing, organising and exporting
3D assets (glTF/GLB, FBX, OBJ, textures) for animation and game teams. It has a
React + TypeScript + Vite front end, Vercel serverless API routes under `api/`,
and Supabase for authentication, Postgres and file storage.

## Stack

- **Front end:** React 19, React Router 7, Tailwind CSS 4, three.js, Monaco editor
- **API:** Vercel functions in `api/` (plain JS, ES modules), service-role Supabase client
- **Data:** Supabase Auth, Postgres tables (projects, assets, scene_versions, …), Storage buckets `scene-assets` and `scene-upload-tmp`
- **Tests:** Vitest (unit), Playwright (end-to-end), ESLint, TypeScript

## Getting started

```bash
npm ci
cp .env.example .env.local   # then fill in your Supabase values
npm run dev
```

`npm run dev` serves the app on Vite's default port. The dev server accepts
`localhost`, `127.0.0.1` and `*.local` hosts. Add others with
`DEV_ALLOWED_HOSTS=my-host.local` in `.env.local`.

### Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | browser | Supabase project URL (required) |
| `VITE_SUPABASE_ANON_KEY` | browser | Public anon key (required) |
| `NEXT_PUBLIC_SUPABASE_URL` | API | Same URL, read by `api/db-client.js` |
| `SUPABASE_SERVICE_ROLE_KEY` | API only | Secret key. Bypasses row-level security. Never expose it. |
| `STRIPE_SECRET_KEY` | API, optional | Enables the marketplace purchase path (see below) |
| `FULLSTACK_PROJECT_REF`, `FULLSTACK_RESTORE_API_URL` | API, optional | Database wake-up hook (see below) |
| `E2E_EMAIL`, `E2E_PASSWORD` | tests, optional | Test account for Playwright; tests are skipped without them |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Type-checks (`tsc -b`) and builds to `dist/` |
| `npm run lint` | ESLint (errors fail CI; warnings are advisory) |
| `npm run test:unit` | Vitest unit tests (no network needed) |
| `npm run test:e2e` | Playwright tests against a production build |

## Deployment (Vercel + Supabase)

1. Create a Supabase project and apply the schema for the tables used in `api/`
   (`projects`, `project_members`, `assets`, `folders`, `scene_versions`,
   `upload_sessions`, `exports`, `comments`, `webhooks`, `webhook_deliveries`,
   `notifications`, `api_keys`, `gallery_*`, `marketplace_*`, `analytics_events`, `docs`).
2. Create the storage buckets `scene-assets` and `scene-upload-tmp`.
3. Import the repository in Vercel and set the variables from the table above.
4. `vercel.json` rewrites every non-API path to `index.html` (client-side routing)
   and sets basic security headers.

Users must confirm their e-mail address before the API accepts their session.
Keep "Confirm email" enabled in Supabase Auth.

## Security notes

- Every API route checks project membership and role (`requireProjectAccess`).
  Bulk operations (`PUT`/`DELETE /api/assets`) require all ids to belong to one
  project that the caller can edit.
- Upload validation sniffs file headers and rejects content that does not match
  its extension. SVG and HTML are not accepted. Storage content types come from
  the extension, never from the client.
- Webhook signing secrets are returned once, on creation. Outbound webhook URLs
  must be public `https://` addresses. Signatures use HMAC-SHA256 with the
  per-webhook secret, and redirects are not followed.
- The browser never receives the service-role key. Scripts written by users run in a
  Web Worker with network globals removed. That isolation is a convenience, not a
  hard security boundary.

## Known limitations

- **Storage visibility:** uploads and exports are stored in a bucket whose files
  are reachable by their public URL. Making the bucket private and serving files
  through signed URLs is the recommended next step; the front end currently uses
  `public_url` directly.
- **Marketplace:** a purchase creates a `pending` record, but no Stripe checkout
  session or webhook completes it yet. Creator balances do not subtract payouts.
- **API keys** can be created in Settings, but no route accepts them yet.
- **Database wake-up hook:** `api/db-client.js` calls `triggerRestore()` after any
  Supabase 5xx response when `FULLSTACK_*` variables are set. Check what the
  configured endpoint does before enabling it in production.
- **Rate limiting** for API keys is per serverless instance, not global.

## Project layout

```
api/            Vercel functions (assets, uploads, projects, exports, collaboration, platform, scene-versions)
src/            React application (pages, components, contexts, lib)
e2e/            Playwright end-to-end tests
tests/          Vitest unit tests
public/         Static assets, service worker, manifest
```
