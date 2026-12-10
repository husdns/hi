-- NO GOD — D1 schema
-- Apply with: npx wrangler d1 migrations apply no-god --remote

CREATE TABLE IF NOT EXISTS subscriptions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint         TEXT    NOT NULL UNIQUE,         -- one row per browser/device push channel
  p256dh           TEXT    NOT NULL,
  auth             TEXT    NOT NULL,
  user_agent       TEXT,
  active           INTEGER NOT NULL DEFAULT 1,      -- 0 = paused by the subscriber
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  last_attempt_at  INTEGER NOT NULL DEFAULT 0,
  last_success_at  INTEGER,
  failure_count    INTEGER NOT NULL DEFAULT 0,
  sent_count       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_subs_active_attempt ON subscriptions(active, last_attempt_at);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('title',      'NO GOD'),
  ('body',       'خرب الله'),
  ('icon',       '/icons/icon-192.png'),
  ('badge',      '/icons/badge-96.png'),
  ('image',      '/icons/notification-banner.png'),
  ('url',        '/'),
  ('enabled',    '1'),
  ('total_sent', '0'),
  ('total_failed','0'),
  ('last_run_at', '0');

CREATE TABLE IF NOT EXISTS logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  level      TEXT    NOT NULL,   -- info | warn | error
  kind       TEXT    NOT NULL,   -- cron | test | admin | subscription | system
  message    TEXT    NOT NULL,
  sent       INTEGER NOT NULL DEFAULT 0,
  failed     INTEGER NOT NULL DEFAULT 0,
  removed    INTEGER NOT NULL DEFAULT 0,
  details    TEXT
);
CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at DESC);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip         TEXT
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
);
