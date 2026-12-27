# Architecture

```text
React / Vite (5173) → /api → Express (5000) → Mongoose → conflictfree_app_dev
Integration tests  → Express in the test process → Mongoose → conflictfree_app_test
```

Vite proxies relative API requests. React uses one fetch helper. Express routes live in `app.js` so tests can run without starting the development server. Only `server.js` opens the application listener and database connection.

`GET /api/health` returns HTTP 200 when the API responds. Check `health.status` for degraded service. A connected result requires a successful MongoDB ping. The server retries initial connection failures and the driver handles later reconnects.

The single local member supports transaction tests but provides no failover. The integration check verifies commit and rollback using a unique test document and removes it afterward.

Registration trims and lowercases email addresses. A unique index prevents duplicate accounts even during simultaneous requests. The API hashes passwords with bcrypt at cost 12 and rejects inputs beyond 72 UTF-8 bytes. A signed session cookie carries the user ID and session version. The response body contains only public profile fields.
