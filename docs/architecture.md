# Architecture

Parts marked _planned_ do not exist yet.

## Parts

One Node.js process serves the API, the live connection (_planned_, M3) and the built web app from one address.
PostgreSQL is the only source of truth. There is no Redis until a second server process is needed.

| Layer         | Location                                | Rule                                                        |
| ------------- | --------------------------------------- | ----------------------------------------------------------- |
| Interface     | `apps/web`                              | Shows state and sends commands. Never decides an outcome    |
| Transport     | `apps/server`                           | Checks identity, permission and input, then calls a service |
| Contracts     | `packages/shared`                       | Zod schemas for everything that crosses the network         |
| Auction rules | `packages/auction-core` (_planned_, M4) | No network, database or clock access; time is passed in     |
| Storage       | `database`                              | Tables, migrations, transactions                            |

The server runs its TypeScript directly with Node's type stripping, so only the web app has a build step.

## Accounts

`apps/server/src/routes/auth.ts` checks input, passes it to Better Auth and translates the answer. Better Auth hashes
passwords and stores sessions in PostgreSQL. The browser holds only an HttpOnly cookie. Every protected route calls
`requireUser`, which reads the session and the account status from the database, so a suspension takes effect on the next
request.

Rate limits use the connection's address. The server sets that itself and ignores forwarded addresses unless
`TRUSTED_PROXY_HOPS` says how many proxies to trust.

## Match states (_planned_, M3 and M4)

| From        | To                              | Cause                                              |
| ----------- | ------------------------------- | -------------------------------------------------- |
| WAITING     | READY_CHECK, CANCELLED          | Host starts the ready check, or cancels            |
| READY_CHECK | WAITING, IN_PROGRESS, CANCELLED | Someone is not ready, everyone is, or host cancels |
| IN_PROGRESS | PAUSED, COMPLETED, CANCELLED    | Host pauses, items run out or the host ends it     |
| PAUSED      | IN_PROGRESS, CANCELLED          | Host resumes or cancels                            |

COMPLETED and CANCELLED are final. A match item goes SELECTED_FOR_MATCH, IN_AUCTION, then SOLD or UNSOLD.
The catalogue has its own status (DRAFT, PUBLISHED, ARCHIVED), which a match never changes.

## Placing a bid (_planned_, M4)

1. Take the sender's identity from their session, never from the message.
2. Open a transaction and lock the match row.
3. If this request ID was seen before, return the original outcome.
4. Read the time, then check state, deadline, amount and available budget.
5. Save the bid, move the reservation, set the deadline and add the numbered room event.
6. Commit, then tell the room.

Closing an item takes the same lock and re-reads the deadline, so a bid and a close cannot both win.
Settling an item twice changes nothing: one ownership per match item is a database constraint.

## Reconnecting (_planned_, M5)

Events are numbered per room. A returning player gets a full snapshot with the last number and applies only later
events. If a number is missing, the browser asks for a new snapshot.
