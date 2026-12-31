# Progress

| Day | Working outcome | Checks | Pending |
| --- | --- | --- | --- |
| 1 | React and Express health page, isolated local MongoDB replica set | Clean install, 7 API/config/UI tests, 2 live database tests including commit and rollback, build, desktop and 390px browser, clean restart and ignore rules. Confirmed API reconnects when MongoDB starts late. | None |
| 2 | Local signup, browser time zone and seven-day HTTP-only session cookie | Invalid input, simultaneous duplicate signups, bcrypt limits, safe profile, cookie flags, UTC fallback, desktop and 390px browser retry, build | None |
| 3 | Sign-in, logout, protected dashboard, session restoration and origin checks | Expired cookies, revocation on local MongoDB, blocked origins, simulated late responses, desktop and 390px browser checks, refresh, API outage and retry, build | None |
| 4 | Google sign-in, single-use callbacks, verified linking and failed account switches | 57 tests and build passed. Verified local callback, concurrent links and password access on MongoDB. Desktop and 390px browser checks covered simulated consent, denial, invalid state, conflicts, outage recovery and disabled sign-in. | Live Google consent |

Resume with Day 5 on request for email verification and resend. Confirm [live Google sign-in](SETUP.md#google-sign-in) and refresh the dashboard.
