# Decisions

The owner approved the build plan, with this stack and these rules, on 22 December 2026.

| Decision                                                                   | Reason                                                                                                                                                |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| React with Vite, served by the game server                                 | The game is behind sign-in and gains little from Next.js. One address keeps cookies simple                                                            |
| Fastify, and Socket.IO from M3                                             | Named in the specification                                                                                                                            |
| PostgreSQL with Drizzle                                                    | Row locks order simultaneous bids, and the SQL stays visible                                                                                          |
| Better Auth for accounts                                                   | Handles password hashing, sessions and resets                                                                                                         |
| TypeScript 6.0                                                             | typescript-eslint 8.77 does not support TypeScript 7                                                                                                  |
| Real companies with their real logos are auctioned                         | Asked for by the owner. Logos come from sets whose licence allows reuse, listed in `docs/logos.md`. "How to play" says the companies are not involved |
| Whole credits, at most 1,000,000,000 per value                             | Avoids rounding, and sums stay exact in JavaScript                                                                                                    |
| The clock does not restart on every bid                                    | Specification default. A restart-on-bid room setting was offered to the owner, who has not answered                                                   |
| The leading bid is reserved, released when outbid, charged on sale         | Recommended by both documents                                                                                                                         |
| A repeated request ID returns the original outcome                         | DUPLICATE_REQUEST is only for the same ID with different bid details                                                                                  |
| Events are numbered per room                                               | Reconnecting players follow one sequence                                                                                                              |
| No chat until moderation exists (M7)                                       | The specification allows chat only with moderation and rate limits                                                                                    |
| A rematch opens a new room with copied settings                            | Join codes expire when a room completes                                                                                                               |
| Host may skip only an item with no bids; ending waits for the current item | The host may also be bidding                                                                                                                          |
| Every pause is shown and logged                                            | Same reason                                                                                                                                           |
| An item whose deadline passed during an outage reopens for 10 seconds      | Players could not bid while the server was down                                                                                                       |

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
| Rooms change through the HTTP API; the live connection delivers state, and takes bids since M5                         | One place checks identity, input and permission                                                                                 |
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

### Added in M4 and M5

| Decision                                                                             | Reason                                                                                           |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Bids travel over the live connection                                                 | It is the fastest path, and the answer returns the same way                                      |
| A bid counts from the moment it reaches the server                                   | Waiting behind other bids should not make it late                                                |
| The leader cannot raise their own bid                                                | It could only cost them more                                                                     |
| 4 seconds between items                                                              | Time to see who won. The specification gives no length                                           |
| Everyone sees everyone's remaining credits                                           | They can be worked out from the public bids anyway                                               |
| Someone who leaves a match cannot return, and their bid stands                       | Otherwise leaving would be a way to take a bid back                                              |
| An absent player keeps their seat until the match ends                               | A lost connection should not cost anyone the game                                                |
| A match everyone has left for 10 minutes ends, and the open bid is released          | Finished sales stand                                                                             |
| Resuming gives at least 5 seconds                                                    | Nobody should lose an item because play resumed with an instant left                             |
| At most 15 bids per person every 5 seconds                                           | Far more than a person needs, and it limits scripts                                              |
| Players bid on a percentage of a company, and its worth today is public              | Chosen by the owner. With secret values players paid about three times what companies were worth |
| All stakes together are worth about as much as all credits together                  | Nobody has to overpay to get something. Checked with simulated games                             |
| After the auction a made-up market moves the prices 5 times, every 15 seconds        | Chosen by the owner. A made-up market works for every company and needs no outside service       |
| News is silly and is right 4 times in 5                                              | The companies are real, so no headline may be something that could happen                        |
| Players can sell a whole stake between rounds, but not buy                           | It gives them a decision to make in every round, without starting a second auction               |
| The host can close the market, but the prices still move once more                   | The host is a player too, and must not stop at their own best moment                             |
| The most credits left plus what the shares brought in wins, and ties share the place | Credits kept are worth as much as credits won                                                    |

### Added in M6

| Decision                                                                   | Reason                                                                        |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Any player of a finished match can ask for a rematch, and becomes its host | The old host may have left                                                    |
| Others are shown the rematch but join it themselves                        | Nobody is put in a room without asking                                        |
| Every player can see all bids of a match                                   | They were public while it was played. Credit histories stay private           |
| A summary is copied as text                                                | A public results page would show other players' names to anyone with the link |

### Added in M7

| Decision                                                                    | Reason                                                                         |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Spectators are allowed by default, and the host can turn them off           | Specification default                                                          |
| Watching starts once the auction runs, with the room code for private rooms | The lobby is for the players                                                   |
| Spectators cannot read or write in the chat                                 | The specification calls them read-only, and players may talk about their plans |
| Players see how many people are watching                                    | Nobody should be watched without knowing                                       |
| A blocked person is not told                                                | Avoids arguments                                                               |
| Only people who were in the same room can report each other                 | Stops reports about strangers                                                  |
| Threats and harassment come first in the queue                              | The specification asks for a severity but gives no scale                       |
| Reading a room's chat needs a reason and is logged                          | It is a private conversation                                                   |
| Staff do not see email addresses                                            | They do not need them                                                          |
| Admins cannot demote each other in the app                                  | One stolen account could otherwise lock out the rest. The command line can     |
| Credit corrections (MATCH_ADJUSTMENT) have no screen                        | Nothing needs them yet, and they are easy to misuse                            |

### Added in M8

| Decision                                                               | Reason                                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Too many wrong passwords pause sign-in for that account for 15 minutes | Stops guessing from many addresses, at the cost that someone can cause the pause on purpose |
| At most 10 open tabs per player                                        | Far more than anyone needs                                                                  |
| The server runs as a limited database user                             | A flaw in the server then cannot rewrite bids or credits                                    |

## Open

Confirm before public launch: theme, teams or simple collections, scoring, public rooms, guest accounts, item source,
hosting and email provider.

### The look, from the owner's two pictures

| Decision                                                             | Why                                                            |
| -------------------------------------------------------------------- | -------------------------------------------------------------- |
| Purple and navy in one theme, cyan frames, gold for credits          | One picture was purple and the other navy, so both are blended |
| No catalogue, inventory, search, bell or items with hour-long timers | The game has none of these. Items are only sold live in a room |
| The label under an item is its category                              | Items have no rarity such as "epic"                            |
| Pausing is a switch, skipping is a button                            | Skipping happens once and cannot be switched back              |
| No credit balance outside a room                                     | Every match starts with its own budget                         |
| The game's name is in `packages/shared/src/brand.ts` only            | Easy to change                                                 |
