export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  // vars (wrangler.jsonc)
  SITE_URL: string;
  MAX_PUSH_PER_RUN?: string;
  /** Development only: allow http://127.0.0.1 push endpoints (for the local mock push service). Never set in production. */
  DEV_ALLOW_LOCAL_PUSH?: string;
  // secrets (wrangler secret put …) — never shipped to the browser
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT?: string;
  ADMIN_PASSWORD: string;
}
