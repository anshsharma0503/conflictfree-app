# ConflictFree Scheduler

A meeting scheduler for finding a time when people and rooms are available. You can check service health and register with your name, email and password. Signup saves the browser time zone and starts a seven-day session. The schedule alongside the form is an illustration.

## Run locally

Use PowerShell in the project root. Install Node.js and MongoDB and generate a [local session key](SETUP.md#session-key) once per checkout.

```powershell
npm ci
npm run db
```

When you see `MongoDB ready`, keep that terminal open. In a second terminal at the same root, run `npm run dev`.

Open [localhost:5173](http://localhost:5173). Look for **Running** and **Connected**, then select **Create account**. The confirmation shows your saved profile. Login and session restoration on refresh are still pending.

Use Ctrl+C in the app terminal, then the database terminal, to stop.

| Root command | What it checks |
| --- | --- |
| `npm test` | API, configuration and React behavior without a database |
| `npm run test:db` | Registration, session cookies and transactions on the test database |
| `npm run build` | Production frontend build in `frontend/dist` |

[Architecture](ARCHITECTURE.md) · [Progress](PROGRESS.md)
