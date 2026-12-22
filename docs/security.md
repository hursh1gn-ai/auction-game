# Security review

Done in M8 by reading all server code against the specification (section 17), then testing each doubt against a local
copy. It was done by the same author as the code. Have someone independent look before a public launch.

## Found and fixed

Each has a test in `tests/integration/security.test.ts` that failed before the fix.

| Problem                                                                                                      | Fix                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Guessing one account's password from many addresses was not limited                                          | 20 attempts per account in 15 minutes, as well as the limit per address                                                          |
| Anyone could have reset emails sent to one person again and again                                            | 5 per email address an hour                                                                                                      |
| Reading pages and opening connections had no limit                                                           | 1,200 requests and 300 live connections per address a minute, 10 open tabs per player, 30 room requests per player in 10 seconds |
| After a password change, live connections made with the old session lasted up to a minute                    | They end at once                                                                                                                 |
| A zero byte in a search or form caused a server error                                                        | It is refused as a bad request                                                                                                   |
| The regular session check asked the database about every player at the same moment, which could hold up bids | One at a time. Found by reading, without a test of its own                                                                       |

Also changed:

- The server can run as a database user that cannot change tables or rewrite bids, credits, sales, events or the staff log.
  See [operations](operations.md).
- A request has 30 seconds to arrive.
- An outdated esbuild inside a development tool was replaced. `pnpm audit` now reports nothing.
- Floods are logged once each.

## Checked, with nothing to fix

- Every address needs a session, apart from health checks and the sign-in forms, and every staff address refuses players. The
  test reads the list of addresses from the server, so new ones are included.
- Outsiders cannot read or change a room, and a player ID sent by a browser is never trusted.
- Future share prices do not exist before their round: each is drawn in the transaction that publishes it. See `docs/architecture.md`.
- Simultaneous bids, repeated requests, late bids and settling twice.
- SQL injection: all values are parameters. Script injection: React escapes all text, and the page only runs its own scripts.
- Requests and live connections from other sites are refused.
- In production mode, cookies are secure and hidden from scripts, and HTTPS is enforced.
- No passwords, emails or session tokens in the log of a sign-up, and no server settings in the web app.

## Known risks

- Staff sign in with a password only. Add a second factor before giving many people staff roles.
- Email addresses are not verified, and sign-up reveals whether an address has an account.
- Someone can lock a player out of signing in for 15 minutes by guessing wrongly on purpose. Open sessions keep working.
- Sessions are stored readable in the database. Treat backups like passwords: keep them encrypted and private.
- Players in one room can agree outside the game to bid together. Nothing detects this.
- There is no error tracking service or alerting. Errors are only in the log.
