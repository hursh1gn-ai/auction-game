# Requirements checklist

**Done** means built and covered by the named test. **Partial** says what is missing. Everything else is **To do** in the
milestone shown.

## Foundation

| Requirement                                   | Status  | Code                                     | Evidence                                                      |
| --------------------------------------------- | ------- | ---------------------------------------- | ------------------------------------------------------------- |
| App runs locally with a health check          | Done    | `apps/server/src/app.ts`, `apps/web/src` | `tests/unit/app.test.ts`, `tests/e2e/start.spec.ts`           |
| Settings validated at startup                 | Done    | `apps/server/src/config.ts`              | `tests/unit/config.test.ts`                                   |
| Migrations and demo data                      | Done    | `database`                               | `tests/integration/catalogue.test.ts`                         |
| Structured errors without internal details    | Done    | `apps/server/src/app.ts`                 | `tests/unit/app.test.ts`                                      |
| Room settings validated within allowed ranges | Partial | `packages/shared/src/auction-config.ts`  | `tests/unit/auction-config.test.ts`. No room uses it until M3 |
| CI checks                                     | Partial | `.github/workflows/ci.yml`               | Never run; needs GitHub                                       |

## MVP acceptance criteria (specification, section 20)

| #   | Criterion                                                    | Milestone |
| --- | ------------------------------------------------------------ | --------- |
| 1   | Register, sign in and reach the dashboard                    | M1, M2    |
| 2   | Create a private room with a unique code                     | M3        |
| 3   | A second user joins and sees the same lobby                  | M3        |
| 4   | Host sets budget, timer, increment and catalogue             | M3        |
| 5   | Cannot start below the minimum players                       | M3        |
| 6   | Everyone gets the same item and deadline                     | M4, M5    |
| 7   | A valid bid is accepted once and sent to the room            | M4, M5    |
| 8   | Invalid, late, low or unaffordable bids are rejected clearly | M4        |
| 9   | Simultaneous bids cannot corrupt the leader or a balance     | M4        |
| 10  | Late bids extend the deadline only as configured             | M4        |
| 11  | The highest bidder wins and is charged exactly once          | M4        |
| 12  | An unsold item charges nobody                                | M4        |
| 13  | Reconnecting restores the current state                      | M5        |
| 14  | Results match the database                                   | M6        |
| 15  | Users cannot read another user's ledger                      | M6        |
| 16  | Admin actions are permission-checked and logged              | M7        |

## Other required work

| Requirement                                                              | Milestone |
| ------------------------------------------------------------------------ | --------- |
| Responsive screens, visible focus, labels, reduced motion                | M1, M8    |
| Password reset, unique usernames, account status, private data protected | M2        |
| Catalogue browse, search, filters, pagination                            | M2        |
| Item copies frozen when a match starts                                   | M4        |
| Random join codes, rate-limited and expiring                             | M3        |
| Public rooms, host transfer, seats kept on disconnect                    | M3        |
| Read-only spectators                                                     | M5        |
| Append-only ledger with idempotency keys                                 | M4        |
| Pause, resume, skip, cancel and early end                                | M4        |
| Live connection sign-in and room isolation                               | M3, M5    |
| Active matches recovered after a server restart                          | M5        |
| Match history, purchases, unsold items, rematch                          | M6        |
| Rate limits on sign-in, join codes and bids                              | M2 to M5  |
| Security review, 50-room load test, tested backups                       | M8        |

Deferred until after M8: tournaments, computer bidders, blind and reverse auctions, draft mode, trading and voice chat.
