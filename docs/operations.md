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

`pnpm db:seed` adds the starter catalogue, or resets its items, and refuses to run when `NODE_ENV` is `production`.

## Free test version

`render.yaml` sets up the game on [Render](https://render.com/docs/free), with its database on
[Neon](https://neon.com/docs/introduction/plans). Checked on 22 December 2026: neither needs a card. Render's own free
database is not used, because it is deleted after 30 days.

1. Make a Neon project in **AWS Asia Pacific (Singapore)** and copy its connection string, with connection pooling off.
2. In Render, choose **New > Blueprint**, pick this repository, and paste the connection string as `DATABASE_URL`.

If players are mostly in Europe or America, choose Frankfurt or Ohio in both places, and change `region` in `render.yaml` first.

What the free plans mean for players:

- The game sleeps after 15 minutes with nobody connected. The next visitor waits about a minute.
- Render may restart it at any time. A running auction carries on by itself.
- It stops for the rest of the month after 750 hours on Render, or 100 compute hours or 5 GB of traffic on Neon.
- Neon may delete a free database that nobody has used for 90 days.
- Password reset does not work, because no email service is connected.
- It is slow but playable. With the server held to a tenth of a processor and 512 MB here, three rooms of four ran without
  mistakes: 95% of bids were answered within 345 ms, and signing up took one to three seconds. The internet adds to that.

It runs at <https://auction-game-7hqz.onrender.com>. On 22 December 2026 two test players signed up there, joined a private
room and finished a one-item auction, with bids shown after about 340 ms. The right public address was recorded for a sign-up
that carried a made-up `X-Forwarded-For` header.

Render does not follow new commits by itself, because the service was made from the repository's public address. After a push,
open the service in Render and choose **Manual Deploy > Deploy latest commit**.

After deploying to a new place, check in the log that `remoteAddress` shows your own public address, also when a request
carries a made-up `X-Forwarded-For` header. If not, correct `TRUSTED_PROXY_HOPS`.

To make an admin, run `pnpm staff:set-role` on your computer with `DATABASE_URL` set to the Neon address.

## Deploying elsewhere

The steps on any Node.js host are:

1. Create a PostgreSQL 16 database for that environment alone, and set the variables from the README on the host.
2. Back up the database.
3. Run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm db:migrate`.
4. Run `pnpm start` behind HTTPS, then check `/api/health`.

Run one server process only. Several need shared coordination that is not built.

## Database user

Run migrations as the owner of the database, and the game as a user that can do less:

```sql
create role auction_app login password 'choose-a-long-random-one';
```

Then run `pnpm db:grant auction_app` as the owner, and again after every migration. Put `auction_app` in the server's
`DATABASE_URL`. It cannot change tables, or rewrite bids, credits, sales, events or the staff log.

## Before launch

- Read the known risks in the [security review](security.md).
- Connect an email service by writing another `Mailer` in `apps/server/src/mailer.ts`, then verify email addresses.
- Set `TRUSTED_PROXY_HOPS` to the host's number of proxies. Too high lets players dodge rate limits by faking an address,
  and too low makes everyone share one limit.

## Rolling back

Deploy the previous version of the code. Migrations are not reversed automatically, so make each one work with the
previous version too. If data is damaged, restore the backup.

## Backup and restore

```bash
pg_dump --format=custom --no-owner --no-privileges --file=auction.dump "$DATABASE_URL"
pg_restore --no-owner --exit-on-error --dbname="$EMPTY_DATABASE_URL" auction.dump
```

Restore into a new, empty database, run `pnpm db:migrate` and `pnpm db:grant` on it, check it, then point `DATABASE_URL` at
it. Backups hold email addresses and open sessions, so keep them encrypted and private.

This was practised on 22 December 2026. A backup was taken while five auctions were running and restored into an empty
database. A server started on the copy picked up all five auctions and finished them, and the records had no mistakes. That
backup was tiny, so time a restore with real data. Turn on the host's automatic backups before launch.

## Load test

`pnpm test:load` plays 50 whole auctions at once against a real server on a throwaway database, then checks every sale,
balance and bid in the records. `--players 10` fills the rooms, and `--crash` kills the server in the middle. Only run it on
your own computer. It needs a database user that may create databases and users.

Results from 22 December 2026, with players, server and database sharing one machine with 4 processors, and so without
internet delay:

|                                                      | 50 rooms of 4        | 50 rooms of 10       | 50 rooms of 4, server killed             |
| ---------------------------------------------------- | -------------------- | -------------------- | ---------------------------------------- |
| Bids answered                                        | 14,867               | 21,003               | 9,826                                    |
| 95% of bids answered within (target 500 ms)          | 26 ms                | 192 ms               | 32 ms                                    |
| Slowest bid                                          | 89 ms                | 623 ms               | 327 ms                                   |
| 95% back after a lost connection within (target 5 s) | 1.5 s                | 1.7 s                | 7.9 s, with the server away for over 3 s |
| Server load                                          | 44% of one processor | 80% of one processor | not measured                             |
| Server memory                                        | 267 MB               | 331 MB               | 280 MB                                   |
| Mistakes in the records                              | none                 | none                 | none                                     |

One server process uses one processor, so about 50 full rooms is close to its limit on this machine. Beyond that, make bids
cheaper or build support for several processes.
