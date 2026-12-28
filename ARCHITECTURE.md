# Architecture

```text
React / Vite (5173) → /api → Express (5000) → Mongoose → conflictfree_app_dev
Integration tests  → Express in the test process → Mongoose → conflictfree_app_test
```

Vite proxies relative API requests from a shared fetch helper. Express mounts the auth router in `app.js`. Only `server.js` opens the application listener and database connection. Credentialed CORS and browser write checks share an explicit list of allowed origins.

`GET /api/health` returns HTTP 200 when the API responds. Check `health.status` for degraded service. A connected result requires a successful MongoDB ping. The server retries initial connection failures and the driver handles later reconnects.

The single local member supports transaction tests but provides no failover. The integration check verifies commit and rollback using a unique test document and removes it afterward.

Registration trims and lowercases email addresses. A unique index prevents duplicate accounts even during simultaneous requests. The API hashes passwords with bcrypt at cost 12 and rejects inputs beyond 72 UTF-8 bytes.

The HTTP-only cookie carries a signed user ID, session version and expiry. Protected requests verify the signature and expiry, then load the current user and match the version in one query. Logout clears this browser’s cookie. Other sessions stay active.

React keeps the profile in memory. On refresh, the dashboard waits for `GET /api/auth/me`. A 401 returns the user to sign-in. Connection errors offer a retry. A late response cannot undo a newer login or logout.
