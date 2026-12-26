# Local setup

Use Node.js 22.13+ on the 22 LTS line, or Node.js 24 or 26 LTS, with npm. Install MongoDB Community Server 8.x and put its `bin` folder on PATH. Check with `node -v`, `npm -v` and `mongod --version`. See the [startup commands](README.md#run-locally).

## MongoDB

`npm run db` starts a single local replica set named `cfAppLocal` on port 27142. On Windows its files and log stay under `%LOCALAPPDATA%\conflictfree-app\mongodb`. Leave it bound to localhost on a trusted machine. It uses no database password.

The app selects `conflictfree_app_dev`. Integration tests use only `conflictfree_app_test`. MongoDB lists a new database after its first write.

## Optional overrides

Copy only the example you need to a sibling `.env` file. Restart the app after changes.

- [backend/.env.example](backend/.env.example) sets `PORT`, `CF_MONGODB_URI` and `CF_TEST_MONGODB_URI`. For an existing dedicated Atlas cluster, use separate connection strings with the database names above. Skip the local database command if both use Atlas.
- [frontend/.env.example](frontend/.env.example) sets `WEB_PORT` and the Vite proxy target `API_ORIGIN`. Match that origin to the API port. Keep credentials out of frontend files.

## Troubleshooting

- **Unavailable** — Check [API health](http://localhost:5000/api/health) and the development terminal. If a port is taken, check for an existing instance before starting another.
- **Disconnected** — Wait for `MongoDB ready` and select **Check again**. If startup fails, check `mongod.log` and port 27142. Leave unrelated services running.
- **Stopping** — Press Ctrl+C once per terminal and wait for shutdown before closing it.
