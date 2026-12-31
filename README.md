# Notes database

Prisma models for PostgreSQL, covering users, notes, tags, note tags, directed note links, revisions, webhooks and webhook events.

## Setup

```powershell
npm install
Copy-Item .env.example .env
# Set DATABASE_URL in .env to your PostgreSQL database.
npm run db:validate
npm run db:generate
npm run db:migrate
```

If `.env` already exists, keep it and update its connection string as needed. Use `npm run db:deploy` to apply committed migrations in deployment environments.

## Design

The models live in `prisma/schema.prisma`. The initial SQL migration is in `prisma/migrations/`. Composite foreign keys prevent notes from being tagged or linked across users. SQL checks prohibit self-links and negative webhook attempt counts.

Application code must enforce access permissions, hash passwords and protect webhook secrets.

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
