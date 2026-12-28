# Local setup

Use Node.js 22.13+ on the 22 LTS line, or Node.js 24 or 26 LTS, with npm. Install MongoDB Community Server 8.x and put its `bin` folder on PATH. Check with `node -v`, `npm -v` and `mongod --version`. See the [startup commands](README.md#run-locally).

## Session key

On a fresh checkout, run this once at the project root. It writes a random signing key to the ignored `backend/.env` file and refuses to overwrite an existing file.

```powershell
node -e "const key = require('node:crypto').randomBytes(32).toString('hex'); require('node:fs').writeFileSync('backend/.env', 'CF_SESSION_SECRET=' + key + '\n', { flag: 'wx', mode: 0o600 })"
```

If you already have a backend environment file, retain its settings. Set `CF_SESSION_SECRET` privately to 32 random bytes encoded as 64 hexadecimal characters. Restart the API after a change. Replacing the key invalidates existing sessions.

## MongoDB

`npm run db` starts a single local replica set named `cfAppLocal` on port 27142. On Windows its files and log stay under `%LOCALAPPDATA%\conflictfree-app\mongodb`. Leave it bound to localhost on a trusted machine. It uses no database password.

The app selects `conflictfree_app_dev`. Integration tests use only `conflictfree_app_test`. MongoDB lists a new database after its first write.

## Optional overrides

Add overrides to the corresponding `.env` file and restart the app after changes.

- [backend/.env.example](backend/.env.example) sets `PORT`, `CF_MONGODB_URI` and `CF_TEST_MONGODB_URI`. For an existing dedicated Atlas cluster, use separate connection strings with the database names above. Skip the local database command if both use Atlas.
- `CF_WEB_ORIGINS` in `backend/.env` defaults to `http://localhost:5173`. If you change the frontend port, match it here. List exact browser origins separated by commas, without paths or trailing slashes. Use `localhost` consistently so cookies stay on one host.
- [frontend/.env.example](frontend/.env.example) sets `WEB_PORT` and the Vite proxy target `API_ORIGIN`. Match that origin to the API port. Keep credentials out of frontend files.

## Troubleshooting

- **Unavailable** — Check [API health](http://localhost:5000/api/health) and the development terminal. If a port is taken, check for an existing instance before starting another.
- **Disconnected** — Wait for `MongoDB ready` and select **Check again**. If startup fails, check `mongod.log` and port 27142. Leave unrelated services running.
- **Request origin denied** — Check the browser address against `CF_WEB_ORIGINS` and restart the API after any change.
- **Stopping** — Press Ctrl+C once per terminal and wait for shutdown before closing it.
