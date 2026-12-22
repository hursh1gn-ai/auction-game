# Requirements checklist

**Done** means built and covered by the named test. **Partial** says what is missing. Everything else is **To do** in the
milestone shown.

## Foundation

| Requirement                                           | Status                         | Code                                                  | Evidence                                                                                        |
| ----------------------------------------------------- | ------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| App runs locally with a health check                  | Done                           | `apps/server/src/app.ts`, `apps/web/src`              | `tests/unit/app.test.ts`, `tests/e2e/screens.spec.ts`                                           |
| Settings validated at startup                         | Done                           | `apps/server/src/config.ts`                           | `tests/unit/config.test.ts`                                                                     |
| Migrations and starter items                          | Done                           | `database`                                            | `tests/integration/catalogue.test.ts`                                                           |
| Structured errors without internal details            | Done                           | `apps/server/src/app.ts`                              | `tests/unit/app.test.ts`                                                                        |
| Password sign-up, sign-in, sign-out, reset            | Partial                        | `apps/server/src/routes/auth.ts`                      | `tests/integration/accounts.test.ts`, `tests/e2e/accounts.spec.ts`. Real emails need a provider |
| Unique usernames, display name cooldown, avatars      | Done                           | `apps/server/src/routes/me.ts`                        | `tests/integration/accounts.test.ts`                                                            |
| Suspended accounts blocked                            | Done                           | `apps/server/src/session.ts`                          | `tests/integration/accounts.test.ts`                                                            |
| Email and password hash never sent to others          | Done                           | `packages/shared/src/account.ts`                      | No route returns another user                                                                   |
| Rate limits on sign-in and recovery                   | Done                           | `apps/server/src/auth.ts`                             | `tests/integration/accounts.test.ts`                                                            |
| Changes from other sites refused                      | Done                           | `apps/server/src/app.ts`                              | `tests/unit/app.test.ts`                                                                        |
| Catalogue browse, search, filters, pages              | Removed at the owner's request | `apps/web/src/pages/admin/Items.tsx` for staff        | `tests/integration/catalogue-api.test.ts`                                                       |
| Responsive, accessible screens                        | Done for current screens       | `apps/web/src`                                        | `tests/e2e/screens.spec.ts` checks axe rules, overflow and touch size                           |
| Room settings validated within allowed ranges         | Done                           | `packages/shared/src/auction-config.ts`               | `tests/unit/auction-config.test.ts`, `tests/integration/rooms.test.ts`                          |
| Random join codes, limited and expiring               | Done                           | `apps/server/src/rooms/service.ts`, `routes/rooms.ts` | `tests/integration/rooms.test.ts`                                                               |
| Public rooms, host transfer, seats kept on disconnect | Done                           | `apps/server/src/rooms/service.ts`                    | `tests/integration/rooms.test.ts`                                                               |
| Live connection sign-in and room isolation            | Done                           | `apps/server/src/rooms/live.ts`                       | `tests/integration/rooms.test.ts`                                                               |
| Lobby reconnects with current state                   | Done                           | `apps/web/src/useRoom.ts`                             | `tests/e2e/rooms.spec.ts`                                                                       |
| CI checks                                             | Done                           | `.github/workflows/ci.yml`                            | Runs on GitHub after every change                                                               |

## MVP acceptance criteria (specification, section 20)

| #   | Criterion                                                    | Milestone                                                                            |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 1   | Register, sign in and reach the dashboard                    | Done, `tests/e2e/accounts.spec.ts`                                                   |
| 2   | Create a private room with a unique code                     | Done, `tests/integration/rooms.test.ts`                                              |
| 3   | A second user joins and sees the same lobby                  | Done, `tests/e2e/rooms.spec.ts`                                                      |
| 4   | Host sets budget, timer, increment and catalogue             | Done, `tests/e2e/rooms.spec.ts`                                                      |
| 5   | Cannot start below the minimum players                       | Done, `tests/integration/match.test.ts`                                              |
| 6   | Everyone gets the same item and deadline                     | Done, `tests/e2e/match.spec.ts`                                                      |
| 7   | A valid bid is accepted once and sent to the room            | Done, `tests/integration/match.test.ts`, `tests/e2e/match.spec.ts`                   |
| 8   | Invalid, late, low or unaffordable bids are rejected clearly | Done, `tests/integration/match.test.ts`, `tests/unit/auction-core.test.ts`           |
| 9   | Simultaneous bids cannot corrupt the leader or a balance     | Done, `tests/integration/match.test.ts`                                              |
| 10  | Late bids extend the deadline only as configured             | Done, `tests/integration/match.test.ts`, `tests/unit/auction-core.test.ts`           |
| 11  | The highest bidder wins and is charged exactly once          | Done, `tests/integration/match.test.ts`                                              |
| 12  | An unsold item charges nobody                                | Done, `tests/integration/match.test.ts`                                              |
| 13  | Reconnecting restores the current state                      | Done, `tests/e2e/match.spec.ts`, and a server killed during an item, checked by hand |
| 14  | Results match the database                                   | Done, `tests/integration/match.test.ts`                                              |
| 15  | Users cannot read another user's ledger                      | Done, `tests/integration/match.test.ts`                                              |
| 16  | Admin actions are permission-checked and logged              | Done, `tests/integration/moderation.test.ts`                                         |

## Other required work

| Requirement                                                                     | Milestone                                                                                             |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Responsive screens, visible focus, labels, reduced motion                       | Done, `tests/e2e/screens.spec.ts`                                                                     |
| Item copies frozen when a match starts                                          | Done, `tests/integration/match.test.ts`                                                               |
| Read-only spectators                                                            | Done, `tests/integration/moderation.test.ts`                                                          |
| Append-only ledger with idempotency keys                                        | Done, `tests/integration/match.test.ts`                                                               |
| Pause, resume, skip, cancel and early end                                       | Done, `tests/integration/match.test.ts`                                                               |
| Active matches recovered after a server restart                                 | Done, `tests/integration/match.test.ts`                                                               |
| Match history, purchases, unsold items, rematch                                 | Done, `tests/integration/match.test.ts`, `tests/e2e/match.spec.ts`                                    |
| Secret company values, profit or loss, and places at the end                    | Done, `tests/unit/auction-core.test.ts`, `tests/integration/match.test.ts`, `tests/e2e/match.spec.ts` |
| Rate limits on bids                                                             | Done, `tests/integration/match.test.ts`                                                               |
| Sound and notification settings, data export and deletion (blocking is done)    | Not built                                                                                             |
| Room chat with rate limits, muting, blocking and reports                        | Done, `tests/integration/moderation.test.ts`                                                          |
| Moderator and admin roles, with a permanent log of every action                 | Done, `tests/integration/moderation.test.ts`                                                          |
| Admin: players, reports, rooms, items, categories, announcement                 | Done, `tests/integration/moderation.test.ts`, `tests/e2e/moderation.spec.ts`                          |
| Admin: picture upload and review, CSV import, configuration page, error figures | Not built                                                                                             |
| Second factor for staff                                                         | Not built. A recent sign-in is required                                                               |
| Security review                                                                 | Done, `docs/security.md`, `tests/integration/security.test.ts`                                        |
| Load test with 50 rooms, bids answered within 500 ms                            | Done, `tests/load`, results in `docs/operations.md`                                                   |
| Backups                                                                         | Partial. A restore was practised by hand. Automatic backups need a host                               |
| Database user with limited rights                                               | Done, `database/src/runtime-access.ts`, used by the load test                                         |
| Error tracking, response time figures and product statistics                    | Not built. Structured logs only                                                                       |
| HTTPS, domain, staging and production environments                              | A free test version runs on Render and Neon. No own domain or staging copy yet                        |

Deferred until after M8: tournaments, computer bidders, blind and reverse auctions, draft mode, trading and voice chat.
