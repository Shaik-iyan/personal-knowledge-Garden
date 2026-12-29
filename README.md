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
