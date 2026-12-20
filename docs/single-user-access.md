# Proposed single-user access

Planning only. The current server binds to guest loopback and has no login. Any client that can reach it can write backups. A private URL or the backup username provides no authentication.

## Recommended first option

Allow roughly one to two hours for a Caddy password gate if HTTPS and routing are already available. Certificate trust and VM forwarding may take longer.

1. Pick one stable HTTPS origin. For local use, trust the local CA on the browser device. Changing the origin creates a separate IndexedDB store, so save and verify a snapshot before moving.
2. Keep Node on loopback. Forward only the proxy port. Check Lima's automatic forwarding to ensure the backend cannot be reached directly from untrusted clients. A proxy cannot protect against local processes that can reach Node.
3. Use Caddy's built-in [basic_auth](https://caddyserver.com/docs/caddyfile/directives/basic_auth) across the entire site, including POST /api/backup. Generate a unique password in a password manager and use [caddy hash-password](https://caddyserver.com/docs/command-line#caddy-hash-password) interactively. Put one account and the resulting hash in protected server configuration outside Git. Never embed credentials in the frontend. Use HTTPS throughout the browser connection.
4. Proxy authenticated requests to the Node listener. Keep the backup username as an independent label. Rotate access by replacing the hash and reloading Caddy. Browsers cache Basic credentials, making explicit logout awkward.

## Google alternative

Allow half a day for initial setup and testing. Prefer this if MFA and explicit sign-out matter. Use [OAuth2 Proxy with Google](https://oauth2-proxy.github.io/oauth2-proxy/configuration/providers/google/) behind HTTPS, with Node as its only upstream. Register the exact callback URL, configure secure cookies and keep the client secret and cookie secret outside Git. Use the [authenticated emails file](https://oauth2-proxy.github.io/oauth2-proxy/configuration/overview/) with exactly one verified address. Omit wildcard and domain-wide grants. Require verified email and test denial with a second Google account. Check expired sessions during background saves and show a sign-in prompt if needed.

## Acceptance checks

Verify anonymous page loads and direct API writes fail, rejected requests leave SQLite unchanged, the authorised account can practise and save, and the backend port is inaccessible from outside the trusted boundary. Test credential revocation and session expiry. Keep database permissions restricted and verify recovery separately. Neither option encrypts existing files or protects browser data from someone using an unlocked profile.
