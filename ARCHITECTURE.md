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

React keeps the profile in memory. On refresh, the dashboard waits for `GET /api/auth/me`. A 401 returns the user to sign-in. A late response cannot undo a newer login or logout. If a signup, login or logout response is lost, React checks `/me` before allowing another attempt. It never automatically resubmits the form.

Google sign-in uses the authorization code flow with PKCE. The single API process keeps each attempt for up to ten minutes and consumes it before the code exchange. Restarting the API cancels pending attempts. The server verifies the ID token and nonce, sets the usual session cookie and redirects to `/auth/callback`. React loads the profile via `/me` and shows any sign-in error even when a previous session is still active. No Google tokens are stored.

The Google subject has a unique sparse index. A first link requires a verified local email and a matching Google-verified Gmail or Workspace address. The conditional update preserves the local password. New accounts using third-party mailboxes still need local email verification. [Google’s email ownership guidance](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)

Verification requests update the same user’s last five request times and replace one token hash in a MongoDB transaction. A competing transaction retries against the updated cooldown. Mail runs after commit, so a failed send still counts toward the limit and the old link stays invalid. Signup keeps its session.

The link carries the token in a URL fragment. The page posts it only after confirmation. The API checks expiry, marks the token used and verifies the matching user and email in one transaction. Other tabs recheck the session when notified or refocused.

Password recovery responds before looking up the account. A Google-only address receives sign-in guidance. Password accounts use a separate 30-minute link. React checks its status with a request header, then posts the token and both password fields. An interrupted submission triggers a status check without resubmitting the password.

One transaction consumes the reset link, changes the password hash, confirms the email, removes the old verification link and increments `sessionVersion`. Old cookies fail on their next protected request. The API clears the current cookie and requests a change notice after commit. Account mail runs in the API process and can be lost if it stops before handoff.
