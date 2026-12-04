# Google sign-in for UnGrid

Phase 1 signs users in to the root Next.js app with Google. Account-type selection comes in a later phase. Existing anonymous preview data stays under its original identity. Signing in does not transfer it to a Google account.

## Configure Google

1. In Google Cloud, select the project for UnGrid. Configure the OAuth consent screen with the app name, support contact and intended audience. If using an external app in testing, add the Google accounts that will test it.
2. Create an OAuth client of type **Web application**. Under **Authorized JavaScript origins**, enter the local and production HTTPS origins if requested by your client setup. The server flow uses the redirect URI. Under **Authorized redirect URIs**, add `https://localhost:3000/api/auth/callback` for local development. For hosting, register the exact public HTTPS origin followed by `/api/auth/callback`. The scheme, host, port and path must match.
3. Copy the client ID and secret into the server environment. Keep the secret out of browser code and source control.

Google documents the client setup and redirect rules in its [OpenID Connect guide](https://developers.google.com/identity/openid-connect/openid-connect).

## Run locally

Use Node.js 24 or later. From the repository root, copy `.env.example` to `.env.local` and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Set `SHEETLESS_PUBLIC_ORIGIN=https://localhost:3000`. Use the origin alone, without a trailing slash, path, query or fragment.

```powershell
npm ci
npm run dev -- --experimental-https --hostname localhost --port 3000
```

Trust the local development certificate if prompted during setup, then open [the local app](https://localhost:3000). Keep the hostname and port consistent throughout sign-in.

## Host the app

Run a single Node.js instance with `SHEETLESS_DATA` pointing to a writable persistent directory. Accounts and sessions need the same database across requests and restarts. Configure the Google credentials in the hosting environment and set `SHEETLESS_PUBLIC_ORIGIN` to the exact public HTTPS origin you registered with Google.

When a reverse proxy terminates HTTPS, restrict direct access to the Node.js port and configure the proxy to overwrite `X-Forwarded-Proto` with the protocol it observed. Only then set `SHEETLESS_TRUST_PROXY=1`. Leave this variable unset for direct HTTPS.

## Verify with a real Google account

1. Open the app in a fresh browser profile and start Google sign-in. Complete the consent flow with an authorized test account. Check that the browser returns to the configured HTTPS site and the app recognizes the account.
2. Open the app in a second tab of the same browser profile. Confirm both tabs recognize the same account after refresh.
3. Close both tabs, reopen the site in the same profile and verify the account persists. Sign out, refresh the other tab and verify it requires sign-in again.
4. Start sign-in again and cancel at Google. Verify you can return to the app and start a fresh sign-in attempt.
