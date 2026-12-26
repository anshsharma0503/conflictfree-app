# ConflictFree Scheduler

A meeting scheduler for finding a time when people and rooms are available. The current home page checks the API and MongoDB, shows connection problems and lets you retry. The schedule alongside it is an illustration.

## Run locally

Use PowerShell in the project root. Install Node.js and MongoDB as described in [Setup](SETUP.md). No credentials or environment files are needed for local use.

```powershell
npm ci
npm run db
```

When you see `MongoDB ready`, keep that terminal open. In a second terminal at the same root, run `npm run dev`.

Open [localhost:5173](http://localhost:5173). Look for **Running** and **Connected**. Use Ctrl+C in the app terminal, then the database terminal, to stop.

| Root command | What it checks |
| --- | --- |
| `npm test` | API, configuration and React behavior without a database |
| `npm run test:db` | Live health, transaction commit and rollback with MongoDB running |
| `npm run build` | Production frontend build in `frontend/dist` |

[Architecture](ARCHITECTURE.md) · [Progress](PROGRESS.md)
