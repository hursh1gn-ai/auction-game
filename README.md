# Auction game

A real-time multiplayer auction game played with fictional credits. The server is the auctioneer: it decides
every bid, timer, budget and result, and the browser only shows state and sends commands.

**Current milestone: M8, hardening.** People can gather in a room, chat, play a whole auction, watch others play, look back at
past matches and play again. Staff can handle reports, players, rooms and the catalogue. It has been tested with 50 rooms at
once and has had a [security review](docs/security.md). It is not online anywhere yet. See
[the checklist](docs/requirements-checklist.md).

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer, [pnpm](https://pnpm.io/installation) and
[Docker](https://docs.docker.com/get-started/get-docker/).

1. Copy `.env.example` to `.env`. The values work as they are.
2. Run:

   ```bash
   pnpm install
   pnpm db:up
   pnpm db:migrate
   pnpm db:seed
   pnpm dev
   ```

3. Open <http://localhost:3000> and create an account. Any email address works, because nothing is sent.

Password reset emails are saved as text files in the `.outbox` folder. Open the newest one to find the link.

If you set up an earlier version, copy the new lines from `.env.example` into `.env`, then run `pnpm install`,
`pnpm db:migrate` and `pnpm db:seed` again.

To use your own PostgreSQL 16 instead of Docker, skip `pnpm db:up` and set `DATABASE_URL` in `.env`.

### Try it as two players

One browser holds one account. Open a second browser, or a private window, and create a second account there. Create a
room in the first, copy the invite link, and open it in the second. Mark the second player ready, then start the auction in
the first.

### Make yourself an admin

Create an account in the game, then run `pnpm staff:set-role <username> admin`. Staff tools appear on your profile page.
Roles are `player`, `moderator` and `admin`. This command is also the way back in if no admin can sign in.

## Commands

| Command                 | What it does                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm dev`              | Web app on port 3000 and server on port 4000, reloading on changes                             |
| `pnpm build`            | Builds the web app                                                                             |
| `pnpm start`            | Runs the server with the built web app on port 4000. Set `APP_URL=http://localhost:4000` first |
| `pnpm check`            | Formatting, lint, types and unit tests                                                         |
| `pnpm test:integration` | Database tests, each run in its own temporary database                                         |
| `pnpm test:e2e`         | Browser tests. First run `pnpm exec playwright install chromium`                               |
| `pnpm test:load`        | Plays 50 auctions at once on a throwaway database. Takes about four minutes                    |
| `pnpm db:grant <user>`  | Lets a database user run the game and nothing more                                             |
| `pnpm db:generate`      | Writes a new migration after `database/src/schema.ts` changes                                  |
| `pnpm db:down`          | Stops PostgreSQL and keeps its data                                                            |

The integration tests need a database user that may create databases. The Docker one can.

## Settings

| Variable             | Default                 | Meaning                                                                                 |
| -------------------- | ----------------------- | --------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | none, required          | PostgreSQL address                                                                      |
| `NODE_ENV`           | `development`           | `development`, `test` or `production`                                                   |
| `APP_URL`            | `http://localhost:3000` | The exact address players open. Must be https in production                             |
| `HOST`               | `127.0.0.1`             | Address the server listens on. Hosting needs `0.0.0.0`                                  |
| `PORT`               | `4000`                  | Port the server listens on                                                              |
| `LOG_LEVEL`          | `info`                  | How much is logged                                                                      |
| `AUTH_SECRET`        | none, required          | Signs session cookies. At least 32 characters. Changing it signs everyone out           |
| `TRUSTED_PROXY_HOPS` | `0`                     | Reverse proxies in front of the server. If it is wrong, rate limits misjudge who is who |

## Where things are

- `apps/web`: React app
- `apps/server`: Fastify server
- `packages/auction-core`: the auction rules, with no network, database or clock
- `packages/shared`: data shapes and validation used by both
- `database`: tables, migrations and demo data
- `tests`: unit, integration, browser and load tests
- `docs`: [architecture](docs/architecture.md), [decisions](docs/decisions.md),
  [operations](docs/operations.md), [security](docs/security.md) and [requirements](docs/requirements-checklist.md)

## Known limits

- No email service is connected. In production, password reset answers that it is not available.
- Run one server process only. Presence, match timers and rate limits are kept in its memory.
- Email addresses are not verified, so an account can be created with someone else's address.
- Item pictures cannot be uploaded, and items cannot be imported from a file.
- Staff sign in with a password only. There is no second factor.
- The CI workflow has not run yet, because the code is not on GitHub.
- `pnpm db:up` has not been tested. Development so far used PostgreSQL 16 without Docker.

Next: choose a host and an email service, then put a test version online. See [operations](docs/operations.md).
