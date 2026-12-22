# Architecture

## Parts

One Node.js process serves the API, the live connection and the built web app from one address.
PostgreSQL is the only source of truth. There is no Redis until a second server process is needed.

| Layer         | Location                | Rule                                                        |
| ------------- | ----------------------- | ----------------------------------------------------------- |
| Interface     | `apps/web`              | Shows state and sends commands. Never decides an outcome    |
| Transport     | `apps/server`           | Checks identity, permission and input, then calls a service |
| Contracts     | `packages/shared`       | Zod schemas for everything that crosses the network         |
| Auction rules | `packages/auction-core` | No network, database or clock access; time is passed in     |
| Storage       | `database`              | Tables, migrations, transactions                            |

The server runs its TypeScript directly with Node's type stripping, so only the web app has a build step.

## Accounts

`apps/server/src/routes/auth.ts` checks input, passes it to Better Auth and translates the answer. Better Auth hashes
passwords and stores sessions in PostgreSQL. The browser holds only an HttpOnly cookie. Every protected route calls
`requireUser`, which reads the session and the account status from the database, so a suspension takes effect on the next
request.

Rate limits use the connection's address. The server sets that itself and ignores forwarded addresses unless
`TRUSTED_PROXY_HOPS` says how many proxies to trust.

## Rooms

`apps/server/src/rooms/service.ts` holds every room action. Each one locks the room's row, checks permission, makes the
change and saves a numbered row in `room_events`, all in one transaction. After it commits, `live.ts` sends the new state to
everyone in the room. A step that causes several events, such as a sale, saves one row for each.

A browser opens a WebSocket with its session cookie and asks to join a room's channel. The server checks the seat, joins the
channel, and only then reads the state it sends back, so no change can slip between the two. The browser keeps the state with
the highest sequence and ignores the rest. Someone is offline once all their tabs have been gone for 2 seconds. Sessions
behind open connections are checked again every minute, and at once on sign-out.

## Match states

| From        | To                                  | Cause                                                            |
| ----------- | ----------------------------------- | ---------------------------------------------------------------- |
| WAITING     | READY_CHECK, IN_PROGRESS, CANCELLED | Host asks who is ready, starts once everyone is, or closes       |
| READY_CHECK | WAITING, IN_PROGRESS, CANCELLED     | Host cancels the check, starts once everyone is ready, or closes |
| IN_PROGRESS | PAUSED, COMPLETED                   | Host pauses, items run out, the host ends it or everyone goes    |
| PAUSED      | IN_PROGRESS, COMPLETED              | Host resumes, the host ends it between items or everyone goes    |

COMPLETED and CANCELLED are final. A match item goes SELECTED_FOR_MATCH, IN_AUCTION, then SOLD or UNSOLD. One that was never
offered stays SELECTED_FOR_MATCH. The catalogue has its own status (DRAFT, PUBLISHED, ARCHIVED), which a match never changes.

`rooms/match.ts` holds every match step. Starting copies the settings and the chosen items, so later edits to the catalogue
cannot change a running match.

## Placing a bid

Bids arrive over the live connection.

1. Note the time the message arrived. Take the sender's identity from their session, never from the message.
2. Open a transaction and lock the room's row.
3. If this request ID was seen before, return the original outcome.
4. Check the seat, the match state, the deadline, the amount and the available budget.
5. Save the bid, release the previous leader's reservation, reserve the new one, set the deadline and add the events.
6. Commit, then answer the sender and tell the room.

A browser that gets no answer sends the same request ID again, so a lost answer never becomes a second bid.

Closing an item takes the same lock and re-reads the deadline, so a bid and a close cannot both win. A bid that arrived in
time but gets the lock after the close is refused. Settling an item twice changes nothing: one ownership per match item and
one ledger entry per event are database constraints.

## Budgets

A wallet holds the starting budget, the amount spent and the amount reserved for a leading bid. Every change also adds a
ledger entry. Bids and ledger entries are append-only, which database triggers enforce, and a check constraint stops a wallet
from being overdrawn. The integration tests rebuild every wallet from its ledger after each scenario.

## Timers and recovery

`rooms/clock.ts` sets one timer per running match. A timer only decides when to look: `advanceMatch` reads the deadline from
the database under the lock. A failed step is tried again after a second, and every 5 seconds the server looks for running
matches without a timer.

When the server starts, an open item gets at least 10 seconds, so players can come back. An item that would close more than
3 seconds late is reopened for 10 seconds instead, because nobody could bid.

Browsers measure how far their clock is from the server's and only use it to draw the countdown.

## Spectators and chat

Spectators have their own table and never get a seat, so no rule about players needs an exception for them. They follow the
same live channel as the players. A bid from a spectator fails like a bid from any outsider.

Chat has a separate channel that only seated players join, and it never locks the room, so it cannot hold up a bid. The
server cleans the text, applies the host's and the moderators' mutes, and leaves out people who blocked the sender.

## Staff

`routes/admin.ts` holds every staff route. Each one names the role it needs and reads the role from the database on every
request. Staff also need to have signed in within the last 12 hours. Each change and its log entry are saved in one
transaction, and a database trigger refuses changes to the log.

Moderators handle reports, mute and suspend players, and inspect rooms. Admins can also ban, give roles, close rooms, edit
the catalogue and publish an announcement. Nobody can act on themselves or on staff at their own level. Nothing here can
change a bid, a sale or a finished match.

## Stakes and the made-up market

When a match starts, `drawStake` in `packages/auction-core/src/market.ts` decides which percentage of each company is sold
and what that is worth, from the credits in the room and the size of the company. The size is the catalogue's
`starting_price`. Percentage, worth and opening bid are public and stored with the frozen item copies.

After the last item `finishAuction` opens the market, if somebody bought something. `matches.market_round` counts how often
the prices have moved, and `matches.next_item_at` says when they move next, so the match clock, pausing and recovery work as
they do between items. News about the coming round is saved and shown while players wait. **A price is drawn with the
system's secure random numbers in the transaction that also publishes it.** Until then it exists nowhere, so there is
nothing that a screen, an event, a log or a database query could give away.

A player can sell a whole stake at the current price with `POST /api/rooms/:id/sell`. The request names the price the player
saw, and is refused if that is no longer the price. A sale, its ledger entry and the wallet change are one transaction, and
the primary key of `stake_sales` allows one sale per stake. Prices, news and sales are append-only.

The match ends after round five, one round after the host closes the market, or a few seconds after the last stake is sold.
`rankPlayers` adds the credits left to what each stake brought in or is worth. Matches from before stakes have a hidden value
per item or none at all, and their results still load.

## History and rematches

`rooms/history.ts` reads finished matches, their bids and the credit ledger. Results and bids are only for people who played
in the match. The ledger query always filters by the signed-in player, so there is no way to ask for someone else's.

A rematch is a new room that copies the settings the match was played with and points back to that match. The first player to
ask opens it and becomes its host, and the others join it. A unique index allows one open rematch per match, so players who
ask at the same moment still end up together. The finished match never changes.

## Reconnecting

Reconnecting is the same as connecting: the browser asks to join the channel again and gets the current state, in the lobby
and during a match.
