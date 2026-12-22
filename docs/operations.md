# Operations

## Health

- `GET /api/live` answers 200 while the process runs. Use it to decide whether to restart the process.
- `GET /api/health` answers 200 when the database is reachable and 503 when it is not. Use it to decide whether to send
  traffic.

The server reconnects by itself after a database restart. On SIGTERM it finishes open requests and exits within 10
seconds. It refuses to start with missing or invalid settings and names the ones to fix.

## Migrations

Change `database/src/schema.ts`, run `pnpm db:generate --name what_changed`, read the SQL and commit it. Never edit a
migration that has run anywhere else. The server does not migrate on startup; run `pnpm db:migrate` as its own step.

`pnpm db:seed` adds demo data and refuses to run when `NODE_ENV` is `production`.

## Deploying

No host is chosen, and nothing has been deployed. The steps on any Node.js host are:

1. Create a PostgreSQL 16 database for that environment alone, and set the variables from the README on the host.
2. Back up the database.
3. Run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm db:migrate`.
4. Run `pnpm start` behind HTTPS, then check `/api/health`.

Run one server process only. Several need shared coordination that is not built.

## Before launch

- Connect an email service by writing another `Mailer` in `apps/server/src/mailer.ts`, then verify email addresses.
- Set `TRUSTED_PROXY_HOPS` to the host's number of proxies. Too high lets players dodge rate limits by faking an address,
  and too low makes everyone share one limit.

## Rolling back

Deploy the previous version of the code. Migrations are not reversed automatically, so make each one work with the
previous version too. If data is damaged, restore the backup.

## Backup and restore

```bash
pg_dump --format=custom --no-owner --file=auction.dump "$DATABASE_URL"
pg_restore --no-owner --exit-on-error --dbname="$EMPTY_DATABASE_URL" auction.dump
```

Restore into a new, empty database, check it, then point `DATABASE_URL` at it. In production, turn on the host's
automatic backups and practise a restore before launch.
