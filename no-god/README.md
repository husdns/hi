# NO GOD

A dark, philosophical web experience with real **Web Push** notifications. By default, every subscriber gets «خرب الله» every 10 minutes. The text, title, icon and image can be changed from the admin panel.

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, Framer Motion, Lucide. It is an installable PWA, right-to-left Arabic first.
- **Backend:** a single Cloudflare Worker serves the site and the `/api/*` endpoints. The Vite build (`dist/`) is embedded into the Worker script by `scripts/embed-static.mjs` and served by `worker/static-server.ts` with ETags, cache rules and the CSP. The site therefore deploys as one script, and no separate asset upload is needed.
- **Scheduling:** a Cron Trigger `*/10 * * * *` calls `scheduled()`. Nothing is scheduled with `setInterval`.
- **Push:** Web Push API, VAPID (RFC 8292), and aes128gcm payload encryption (RFC 8291). Both are implemented with WebCrypto, with no Node dependencies.
- **Storage:** Cloudflare D1 holds subscriptions, settings, logs, admin sessions and rate limits.

```
public/sw.js          Service Worker: push → showNotification, click → open site, pushsubscriptionchange
public/manifest.json  PWA manifest
worker/static-server.ts  serves the embedded build + CSP/security headers
worker/index.ts       API routes + scheduled() handler
worker/push-job.ts    Cron job: send to all active subs, drop expired (404/410), counters, logs
worker/webpush.ts     VAPID JWT + aes128gcm encryption
worker/auth.ts        Admin login (constant-time compare, hashed session tokens, HttpOnly cookie, CSRF)
migrations/0001_init.sql   D1 schema
src/                  Landing page, notification UI, /admin dashboard
scripts/              VAPID keygen, icon renderer, e2e + browser tests
```

---

## Live deployment

- Site: https://no-god.hussensami112.workers.dev — admin at `/admin`
- D1 database `no-god` (`d84119a6-a601-4fbf-9c36-246c9ed34166`), cron `*/10 * * * *`
- Updating the site: `npm run deploy`

## Deploy to Cloudflare (step by step)

You need Node 20 or newer and a Cloudflare account. Run every command inside `no-god/`.

```bash
npm install
npx wrangler login                     # opens the browser and authorizes your account
```

### 1. Create the D1 database

```bash
npx wrangler d1 create no-god
```

Copy the printed `database_id` into `wrangler.jsonc` → `d1_databases[0].database_id`. Then create the tables:

```bash
npm run db:migrate:remote
```

### 2. Set your site URL

In `wrangler.jsonc`, set `vars.SITE_URL` to the address the site will have. For example `https://no-god.<your-subdomain>.workers.dev`, or your custom domain.

### 3. Secrets (never in frontend code, never committed)

```bash
npm run vapid          # generates a VAPID key pair and prints it to YOUR terminal only
npx wrangler secret put VAPID_PUBLIC_KEY      # paste the public key
npx wrangler secret put VAPID_PRIVATE_KEY     # paste the private key
npx wrangler secret put VAPID_SUBJECT         # e.g. mailto:you@yourdomain.com  (or https://your-site)
npx wrangler secret put ADMIN_PASSWORD        # a long random password, minimum 12 characters (run again any time to change it)
```

To generate a strong admin password, run `openssl rand -base64 24`.
If you change the VAPID keys later, every existing subscription stops working and users must subscribe again.

### 4. Deploy

```bash
npm run deploy         # tsc + vite build + wrangler deploy
```

Wrangler prints the URL. The Cron Trigger is deployed with the Worker. You can see it under *Workers & Pages → no-god → Settings → Triggers*.

### 5. Verify (in this order)

1. Open the site on a phone and tap **تفعيل الإشعارات**, then allow notifications.
   - **Android** (Chrome, Edge, Firefox, Samsung Internet): works directly in the browser.
   - **iPhone/iPad:** needs iOS 16.4 or newer. Open the site in Safari, then Share → *Add to Home Screen*. Open NO GOD from the new icon, then enable notifications. Push does not work inside a normal Safari tab on iOS.
2. Open `https://<site>/admin`, log in, and press **إرسال تجريبي للجميع**. You should see the notification within seconds.
3. Lock the phone and wait for the next 10-minute mark (UTC :00, :10, :20…). The notification should arrive with the site closed.
4. Watch the runs live with `npx wrangler tail`. Each run logs `cron run {"attempted":…,"sent":…}`. The admin **السجل** tab shows the same data, plus errors.

> The notification arrives "even when the site is closed" only as long as the OS keeps the browser's push service alive. Battery savers, *Do Not Disturb*, or a force-stopped browser on Android can delay or drop messages. This is a platform limit, not something the site can override.

---

## Plans and limits — read this

| | Workers **Free** | Workers **Paid** ($5/mo) |
|---|---|---|
| Outbound requests per cron run | 50 | 10,000 |
| CPU per run | 10 ms | up to 5 min |
| Recommended `MAX_PUSH_PER_RUN` | **45** (the default) | 900 – 5000 |

Each notification is one outbound request plus some encryption CPU. On Free, each run sends to at most 45 subscribers, picking those served longest ago first. With more subscribers than that, each person gets a notification less often than every 10 minutes. For a real audience, use Workers Paid and raise `MAX_PUSH_PER_RUN` in `wrangler.jsonc`.

---

## Admin panel — `/admin`

- Password login. The password is checked in constant time. Sessions are random 256-bit tokens, stored only as SHA-256 hashes. The cookie is `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict` and lasts 12 hours.
- Shows real counts: active, paused and total subscribers; total sent and failed; the last 24 hours; and the last cron run.
- Lets you edit the notification title, text, icon, image, badge and click URL, with a live preview.
- Lets you send a test to everyone or to one subscriber, and turn periodic sending on or off.
- Lists subscriptions (endpoints and keys are never shown) and lets you delete one.
- Shows the log of cron runs, delivery errors, removed subscriptions, admin actions and failed logins, with a filter by level.

## Security

- The VAPID private key and the admin password exist only as Worker secrets. The browser receives only the VAPID **public** key from `/api/config`.
- Every admin route needs a valid session. State-changing admin requests also need the `X-NoGod-Admin` header and must come from the same origin (CSRF protection). The API never sends CORS headers.
- Rate limits are stored in D1:
  - login: 5 per 15 minutes per IP, and 30 per hour globally;
  - subscribe: 10 per minute per IP;
  - self-service: 30 per minute per IP;
  - test sends: 6 per minute.
- Input validation:
  - push endpoints are allowed only on real push services (FCM, Mozilla, Apple, WNS), which blocks SSRF;
  - keys are checked byte-exact;
  - text has length limits and control characters are stripped;
  - URLs must be same-site paths or `https:`;
  - JSON bodies have a size cap.
- To pause or delete a subscription, the browser must prove it owns it by sending the endpoint plus its private `auth` secret.
- Duplicates are impossible: `endpoint` is `UNIQUE`, and subscribing again only refreshes the keys.
- Expired subscriptions are deleted. A 404/410 from the push service deletes the subscription immediately. Repeated 400/403/413 errors delete it after 5 failures.
- `worker/static-server.ts` sets a strict CSP, `X-Frame-Options: DENY`, HSTS and nosniff.

---

## Local development and tests

```bash
cp .dev.vars.example .dev.vars        # then fill: npm run vapid  + an ADMIN_PASSWORD (≥12 chars)
npm run db:migrate:local
npm run build                         # vite build → embed into worker/static/ → typecheck
npx wrangler dev                      # http://127.0.0.1:8787  (site + API + local D1)
```

To trigger the cron handler by hand while `wrangler dev` runs:

```bash
curl "http://127.0.0.1:8787/cdn-cgi/handler/scheduled?cron=*/10+*+*+*+*"
```

For frontend hot reload, run `npm run dev` (Vite on :5173). It proxies `/api` to wrangler on :8787.

**Tests.** Both need `wrangler dev` running and `DEV_ALLOW_LOCAL_PUSH=true` in `.dev.vars`. That flag is for local use only; never set it in production.

```bash
npm run test:e2e                 # 46 API/cron/security checks
node scripts/browser-test.mjs    # 42 Playwright checks: layout, subscribe flow, service worker, admin UI
```

The tests send pushes to `scripts/mock-push-server.mjs`. That mock push service verifies the VAPID JWT with `jose` and decrypts the payload with `http_ece`, an independent implementation from the Worker's. Note: `test:e2e` clears the **local** `subscriptions` table before it runs.

To regenerate the icons: `npm run icons`. This renders them with Playwright Chromium into `public/icons/`.
