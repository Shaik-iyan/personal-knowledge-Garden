# Notes database

Prisma models for PostgreSQL, covering users, notes, tags, note tags, directed note links, revisions, webhooks and webhook events.

## Setup

```powershell
npm install
Copy-Item .env.example .env
# Set DATABASE_URL, ACCESS_TOKEN_SECRET, WEBHOOK_SECRET_ENCRYPTION_KEY, and CORS_ORIGINS in .env.
# Generate each secret with: node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
npm run db:validate
npm run db:generate
npm run db:migrate
```

If `.env` already exists, keep it and update its connection string as needed. Use `npm run db:deploy` to apply committed migrations in deployment environments. Keep `WEBHOOK_SECRET_ENCRYPTION_KEY` backed up and stable; changing it makes encrypted webhook secrets unreadable. `CORS_ORIGINS` is a comma-separated allowlist; an empty value disables cross-origin browser access.

## Design

The models live in `prisma/schema.prisma`. The initial SQL migration is in `prisma/migrations/`. Composite foreign keys prevent notes from being tagged or linked across users. SQL checks prohibit self-links and negative webhook attempt counts.

Application code must enforce access permissions, hash passwords and protect webhook secrets.

## Authentication and authorization

Create an account with `POST /api/auth/register` using `{ "name", "email", "password" }`,
then sign in with `POST /api/auth/login` using `{ "email", "password" }`. Both return a
15-minute bearer access token. Send it on every note or tag request as
`Authorization: Bearer <accessToken>`. Registration requires a 12-128 character password.
Passwords are stored as salted scrypt hashes; the signing secret must be at least 32 bytes.
Registration is limited to 5 requests per client IP per hour, and login to 10 per client IP
per 15 minutes (in-memory limits for a single API process).

Authenticated note and tag endpoints allow 120 requests per client IP per minute. Graph
traversal endpoints allow 12 requests per client IP per minute because they process many
links. These limits use in-memory buckets per API process; deployments with multiple API
instances should use a shared rate-limit store so the budget applies across instances.

## Query performance

`GET /api/notes` keeps its page-based response and also supports keyset pagination with a
`cursor` query parameter. The first request can use `?limit=20&sort=newest`; pass the
returned `pagination.nextCursor` as `cursor` to fetch the next batch. Cursor mode does not
run a total-count query and returns `hasNextPage` and `nextCursor` instead of total pages.
It supports the `newest`, `oldest`, and `updated` sort modes. Page mode remains available
for clients that need totals, though deep page numbers require PostgreSQL to skip earlier
matches.

The query migration adds B-tree indexes for per-user chronological note lists and outgoing
link lookups, plus PostgreSQL `pg_trgm` GIN indexes for case-insensitive substring search
across note titles and content. Apply it with `npm run db:deploy` in deployments (or
`npm run db:migrate` during local development). The database role needs permission to
install `pg_trgm` the first time; if the extension is already enabled, the migration can
create the indexes normally.

All note and tag routes require a valid token. Their owner ID comes from the verified token,
so `userId` in a body or query cannot grant access to another user's data. Missing, invalid,
and expired tokens receive `401`. Use HTTPS in deployment and keep `ACCESS_TOKEN_SECRET`
outside source control. Access tokens are short lived and are not currently revocable before
expiration; users can log in again after expiration.

## Note graph traversal

Notes are vertices and `NoteLink` rows are directed edges. Traversals include only notes
reachable from the starting note and omit the starting note from the returned `data` list.
Pass the owning user's UUID as `userId`:

- `GET /notes/:noteId/traverse/bfs?userId=<uuid>` visits nearest linked notes first.
- `GET /notes/:noteId/traverse/dfs?userId=<uuid>` follows each link path before backtracking.

Both endpoints return `{ success: true, data: [...] }`, with note records in traversal order.

Link creation validates the source and target notes under the supplied `userId`.
Self-links are rejected by the API and by the database check constraint. The
`note_links` primary key on `(source_note_id, target_note_id)` prevents duplicate
directed links, including concurrent duplicate requests. Composite foreign keys
enforce that both endpoints belong to the link's user; deleting either note
cascades to its links. The API validates required UUIDs, then checks ownership and
creates the link in one Prisma transaction. Invalid input returns `400`, missing
or unowned notes return `404`, duplicate links return `409`, and unexpected
database failures are logged and return a generic `500` response.

## Webhook event generation

Successful note, note-link, and tag mutations write a `WebhookEvent` row for each matching webhook owned by the user in the same database transaction as the mutation. Event types are `note.created`, `note.updated`, `note.deleted`, `note.linked`, `note.unlinked`, `tag.created`, `tag.renamed`, `tag.assigned`, and `tag.removed`.

Create a webhook with `POST /api/webhooks` and `{ "endpoint": "https://example.com/hook", "eventTypes": ["note.created"] }`; omit `eventTypes` or use `["*"]` to subscribe to all events. The generated 32-byte secret is returned only when the webhook is created and is encrypted at rest with AES-256-GCM. `GET /api/webhooks` lists the owner's endpoints and subscriptions without secrets, and `DELETE /api/webhooks/:webhookId` removes an endpoint and its queued events.

The worker sends `POST` requests with a JSON body containing `id`, `type`, `createdAt`, and `data`. It includes `X-Webhook-Id`, `X-Webhook-Event`, `X-Webhook-Timestamp`, and `X-Webhook-Signature` headers. Verify the signature as `sha256=` plus the lowercase hex HMAC-SHA256 of `<timestamp>.<raw request body>` using the webhook secret. Respond with any `2xx` status to acknowledge delivery.

Failed requests retry up to 8 total attempts with exponential backoff starting at 5 seconds and capped at 1 hour. Events become `FAILED` after the last attempt; the worker reclaims expired processing leases after 2 minutes. Delivery requires public HTTPS destinations and rejects private, local, and IPv6 tunnel addresses. Apply the webhook delivery migration with `npm run db:deploy` before starting the updated API.
