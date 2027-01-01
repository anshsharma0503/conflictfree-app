# ConflictFree Scheduler

A meeting scheduler for finding a time when people and rooms are available. Sign in with email and password or [configure Google sign-in](SETUP.md#google-sign-in). The protected dashboard shows your account details and a clock in the time zone saved at signup. The schedule alongside the form is an illustration.

## Run locally

Use PowerShell in the project root. Install Node.js and MongoDB and generate a [local session key](SETUP.md#session-key) once per checkout.

```powershell
npm ci
npm run db
```

When you see `MongoDB ready`, keep that terminal open. In a second terminal at the same root, run `npm run dev`.

Open [localhost:5173](http://localhost:5173). Look for **Running** and **Connected**, then select **Create account** or **Sign in**. Refreshing [the dashboard](http://localhost:5173/dashboard) restores your seven-day session. **Log out** clears it in this browser.

After signup, follow the **Verify email** link in your inbox. Without Brevo, use the latest message in `backend/.data/mailbox/`. You can use the dashboard while verification is pending. [Email setup](SETUP.md#email-verification) covers resends and Brevo delivery.

Use [Forgot password?](http://localhost:5173/forgot-password) to request a single-use link. [Resetting your password](SETUP.md#password-recovery) signs out all existing sessions.

Use Ctrl+C in the app terminal, then the database terminal, to stop.

| Root command | What it checks |
| --- | --- |
| `npm test` | API, configuration and React behavior without a database |
| `npm run test:db` | Sign-in, sessions, verification, password resets and transactions on the test database. Google and Brevo calls are simulated. |
| `npm run build` | Production frontend build in `frontend/dist` |

[Architecture](ARCHITECTURE.md) · [Progress](PROGRESS.md)
