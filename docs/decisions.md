# Decisions

The owner approved the build plan, with this stack and these rules, on 22 December 2026.

| Decision                                                                   | Reason                                                                                              |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| React with Vite, served by the game server                                 | The game is behind sign-in and gains little from Next.js. One address keeps cookies simple          |
| Fastify, and Socket.IO from M3                                             | Named in the specification                                                                          |
| PostgreSQL with Drizzle                                                    | Row locks order simultaneous bids, and the SQL stays visible                                        |
| Better Auth from M2                                                        | Handles password hashing, sessions and resets                                                       |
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

## Open

Confirm before public launch: theme, teams or simple collections, scoring, public rooms, guest accounts, item source,
hosting and email provider.
