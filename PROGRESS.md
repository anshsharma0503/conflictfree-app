# Progress

| Day | Working outcome | Checks | Pending |
| --- | --- | --- | --- |
| 1 | React and Express health page, isolated local MongoDB replica set | Clean install, 7 API/config/UI tests, 2 live database tests including commit and rollback, build, desktop and 390px browser, clean restart and ignore rules. Confirmed API reconnects when MongoDB starts late. | None |
| 2 | Local signup, browser time zone and seven-day HTTP-only session cookie | Invalid input, simultaneous duplicate signups, bcrypt limits, safe profile, cookie flags, UTC fallback, desktop and 390px browser retry, build | None |
| 3 | Sign-in, logout, protected dashboard, session restoration and origin checks | Expired cookies, revocation on local MongoDB, blocked origins, simulated late responses, desktop and 390px browser checks, refresh, API outage and retry, build | None |

Resume with Day 4 on request. Add Google sign-in, validate callback state and handle account linking.
