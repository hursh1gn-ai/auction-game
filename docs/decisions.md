# Decisions

The owner approved the build plan, with this stack and these rules, on 22 December 2026.

| Decision                                                                   | Reason                                                                                              |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| React with Vite, served by the game server                                 | The game is behind sign-in and gains little from Next.js. One address keeps cookies simple          |
| Fastify, and Socket.IO from M3                                             | Named in the specification                                                                          |
| PostgreSQL with Drizzle                                                    | Row locks order simultaneous bids, and the SQL stays visible                                        |
| Better Auth for accounts                                                   | Handles password hashing, sessions and resets                                                       |
| TypeScript 6.0                                                             | typescript-eslint 8.77 does not support TypeScript 7                                                |
| Generic demo catalogue of invented items                                   | The theme is not confirmed, and real players or leagues would raise rights questions                |
| Whole credits, at most 1,000,000,000 per value                             | Avoids rounding, and sums stay exact in JavaScript                                                  |
| The clock does not restart on every bid                                    | Specification default. A restart-on-bid room setting was offered to the owner, who has not answered |
| The leading bid is reserved, released when outbid, charged on sale         | Recommended by both documents                                                                       |
| A repeated request ID returns the original outcome                         | DUPLICATE_REQUEST is only for the same ID with different bid details                                |
| Events are numbered per room                                               | Reconnecting players follow one sequence                                                            |
| No chat until moderation exists (M7)                                       | The specification allows chat only with moderation and rate limits                                  |
| A rematch opens a new room with copied settings                            | Join codes expire when a room completes                                                             |
| Host may skip only an item with no bids; ending waits for the current item | The host may also be bidding                                                                        |
| Every pause is shown and logged                                            | Same reason                                                                                         |
| An item whose deadline passed during an outage reopens for 10 seconds      | Players could not bid while the server was down                                                     |

### Added in M1 and M2

| Decision                                                      | Reason                                                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Our own sign-in routes in front of Better Auth                | Only six of its actions are reachable, input is checked first, and session tokens never appear in a response body |
| Every change must come from the exact `APP_URL`               | Stops other sites acting for a signed-in player                                                                   |
| Usernames cannot change; display names can, once every 7 days | The specification asks for a cooldown but gives no length                                                         |
| Passwords need 10 characters and no symbol rules              | Length protects better than required symbols                                                                      |
| Reset links hold the token after `#`                          | That part of an address is never sent to a server, so it stays out of logs                                        |
| Sign-up says when an email is taken                           | Clear for players, but it reveals that an account exists. Revisit when email verification is added                |
| Rate limits are kept in memory                                | Enough for one server. A restart clears them                                                                      |
| The catalogue needs an account                                | The specification gives visitors only the public pages                                                            |
| Settings show only what works today                           | Sound, notifications, blocking and data export arrive with the features they control                              |

### Added in M3

| Decision                                                                                                               | Reason                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Rooms change through the HTTP API; the live connection only delivers state                                             | One place checks identity, input and permission                                                                                 |
| Every event carries the whole room and its sequence number                                                             | A client that missed events is correct again after the next one. Rooms hold at most 10 people, so this stays small              |
| Live connections use WebSocket only                                                                                    | Browsers name the page behind a WebSocket, which lets the server refuse other sites. Networks that block WebSockets cannot play |
| One open room per person                                                                                               | Prevents a player from holding seats in several matches. The database enforces it                                               |
| Join codes have 8 characters from 31, about 850 billion codes                                                          | With 20 tries per person every 10 minutes, guessing is hopeless. A room password adds little and is left out                    |
| Outsiders get the same answer for a private room and a missing one                                                     | Reveals nothing about private rooms                                                                                             |
| An absent host is replaced after 1 minute, an absent player's seat is freed after 2, and an empty room closes after 10 | The specification asks for grace periods but gives no lengths                                                                   |
| Changing settings clears everyone's ready mark                                                                         | They agreed to different rules                                                                                                  |
| Settings lock during the ready check                                                                                   | Same reason                                                                                                                     |
| A removed player cannot rejoin that room                                                                               | Otherwise removal means nothing                                                                                                 |
| The host is ready by starting                                                                                          | They need no extra step                                                                                                         |

## Open

Confirm before public launch: theme, teams or simple collections, scoring, public rooms, guest accounts, item source,
hosting and email provider.
