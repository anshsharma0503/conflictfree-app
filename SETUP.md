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

## Google sign-in

Optional. Leave both Google settings blank to use email and password alone.

1. Use a separate project in [Google Cloud](https://console.cloud.google.com/). Under **Google Auth Platform → Branding**, select **Get started**, enter the app name and your support and contact emails, and select **External** for personal Gmail accounts. While testing, add your Gmail address under **Audience → Test users**. [Google consent setup](https://developers.google.com/workspace/guides/configure-oauth-consent)
2. Under **Data Access**, use only `openid`, email and profile. Under **Clients → Create client**, select **Web application**. Set the JavaScript origin to `http://localhost:5173` and the authorized redirect URI to `http://localhost:5173/api/auth/google/callback`. Vite proxies this callback to the API. [Google web client setup](https://developers.google.com/workspace/guides/create-credentials)
3. Add `CF_GOOGLE_CLIENT_ID` and `CF_GOOGLE_CLIENT_SECRET` to the existing `backend/.env`. Keep the session key. Keep Google credentials out of Git and the frontend.
4. With MongoDB running, restart `npm run dev` from the project root. Open [Sign in](http://localhost:5173/login), choose **Sign in with Google** and use a Gmail address that has no pending local registration. Check that the dashboard shows the right account and survives refresh.

For `redirect_uri_mismatch`, match the first `CF_WEB_ORIGINS` entry plus `/api/auth/google/callback` exactly. The API sends you to the React page `/auth/callback` after handling Google's response. Register only the API callback with Google.

If the API goes offline, select **Try again** after it restarts to check your session. If you see **Account unchanged**, continue to the dashboard and log out before switching accounts. For a linking conflict, use the original sign-in method. Pending local accounts must verify their email before linking.

## Email verification

Leave both Brevo settings blank for local testing. Register a test account and open the newest text file for that address in `backend/.data/mailbox/`. Copy the entire link, including the fragment after `#`, into a new tab. Select **Verify email**. The original dashboard should show **Verified** and hide the banner. These files contain private links. Keep them out of Git and delete them after testing. Production disables the local mailbox.

Verification links use the first `CF_WEB_ORIGINS` entry and the path `/verify-email`, normally `http://localhost:5173/verify-email`. Only the newest link works, once, within 24 hours. Signup and resends count toward one request per minute and five per rolling hour. The dashboard shows the remaining wait.

Use an address you control for a live delivery check.

1. In Brevo, open **Settings → Senders, Domains, IPs → Senders**. [Add a sender](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email) and complete verification if prompted.
2. Under **Settings → SMTP & API → API Keys & MCP**, [create a key](https://help.brevo.com/hc/en-us/articles/209467485-Create-and-manage-your-API-keys) with permission to send transactional emails.
3. In `backend/.env`, set `CF_BREVO_API_KEY` privately and `CF_BREVO_SENDER_EMAIL` to the verified sender address. Restart `npm run dev` from the project root. Keep MongoDB running.
4. Register with your own inbox or select **Resend email** on an unverified account. Check the inbox and spam folder, then verify the newest link on the computer running the app. Provider acceptance alone cannot confirm receipt.

## Password recovery

1. Use a test account with a password and an inbox you control. Keep its dashboard open. In a private window, open [Forgot password?](http://localhost:5173/forgot-password) and request a link. The same message appears for any valid email. Google-only accounts receive Google sign-in instructions.
2. Open the newest reset email on this computer. Without Brevo, use the [local mailbox](#email-verification). The link uses the first `CF_WEB_ORIGINS` entry and `/reset-password`, normally `http://localhost:5173/reset-password`. Include the full fragment after `#`. Only the newest link works, once, within 30 minutes. Reset requests have their own limit of one per minute and five per rolling hour.
3. Enter the new password twice. Check for a change notice, refocus the original dashboard and sign in again with the new password. If the reset response was interrupted, check whether the new password works before requesting another link.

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
