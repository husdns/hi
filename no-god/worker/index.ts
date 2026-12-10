import type { Env } from "./env";
import { HttpError, cleanText, cleanUrl, enforceRateLimit, json, now, readJson, validateEndpoint, validateKey } from "./util";
import { addLog, counts, getSettings, setSettings } from "./db";
import { login, logout, requireAdmin } from "./auth";
import { buildPayload, deliver, runScheduled } from "./push-job";
import { serveStatic } from "./static-server";

type Handler = (req: Request, env: Env, params: Record<string, string>) => Promise<Response>;
const routes: { method: string; pattern: RegExp; keys: string[]; handler: Handler; admin?: boolean }[] = [];
function route(method: string, path: string, handler: Handler, admin = false) {
  const keys: string[] = [];
  const pattern = new RegExp("^" + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
  routes.push({ method, pattern, keys, handler, admin });
}

// ---------------------------------------------------------------- public API

route("GET", "/api/config", async (_req, env) => {
  const s = await getSettings(env);
  return json({
    vapidPublicKey: env.VAPID_PUBLIC_KEY ?? null, // the public key only; the private key never leaves the Worker
    preview: { title: s.title, body: s.body, icon: s.icon, image: s.image },
    enabled: s.enabled === "1",
    intervalMinutes: 10,
  });
});

route("GET", "/api/stats", async (_req, env) => {
  const [c, s] = await Promise.all([counts(env), getSettings(env)]);
  return json({
    subscribers: c.active,
    paused: c.paused,
    totalSent: Number(s.total_sent) || 0,
    enabled: s.enabled === "1",
    lastRunAt: Number(s.last_run_at) || null,
    intervalMinutes: 10,
    serverTime: Date.now(),
  });
});

route("POST", "/api/subscribe", async (req, env) => {
  await enforceRateLimit(env, req, "subscribe", 10, 60);
  const body = await readJson<{ subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }; oldEndpoint?: unknown }>(req);
  const sub = body.subscription;
  if (!sub || typeof sub !== "object") throw new HttpError(400, "Missing subscription");
  const endpoint = validateEndpoint(env, sub.endpoint);
  const p256dh = validateKey(sub.keys?.p256dh, 65, "p256dh");
  const auth = validateKey(sub.keys?.auth, 16, "auth");
  const ua = (req.headers.get("User-Agent") ?? "").slice(0, 300);
  const t = now();

  // pushsubscriptionchange: browser rotated the channel; drop the old one if we still have it.
  if (typeof body.oldEndpoint === "string" && body.oldEndpoint !== endpoint && body.oldEndpoint.length <= 1024) {
    await env.DB.prepare("DELETE FROM subscriptions WHERE endpoint = ?").bind(body.oldEndpoint).run();
  }
  // Endpoint is UNIQUE: the same device/browser can never be stored twice — re-subscribing just refreshes keys.
  const existing = await env.DB.prepare("SELECT id FROM subscriptions WHERE endpoint = ?").bind(endpoint).first<{ id: number }>();
  const row = await env.DB.prepare(
    `INSERT INTO subscriptions (endpoint, p256dh, auth, user_agent, active, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, 1, ?5, ?5)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
       user_agent = excluded.user_agent, active = 1, failure_count = 0, updated_at = excluded.updated_at
     RETURNING id`,
  ).bind(endpoint, p256dh, auth, ua, t).first<{ id: number }>();
  const isNew = !existing;
  if (isNew) await addLog(env, { level: "info", kind: "subscription", message: `New subscriber #${row?.id}` });
  return json({ ok: true, active: true, created: isNew }, isNew ? 201 : 200);
});

/** Subscriber self-service. Requires endpoint + auth secret, which only that browser knows. */
async function ownSubscription(req: Request, env: Env) {
  await enforceRateLimit(env, req, "self", 30, 60);
  const body = await readJson<{ endpoint?: unknown; auth?: unknown }>(req);
  if (typeof body.endpoint !== "string" || typeof body.auth !== "string" || body.endpoint.length > 1024 || body.auth.length > 64) {
    throw new HttpError(400, "endpoint and auth are required");
  }
  const row = await env.DB.prepare("SELECT id, active, auth FROM subscriptions WHERE endpoint = ?").bind(body.endpoint).first<{ id: number; active: number; auth: string }>();
  if (!row || row.auth !== body.auth.replace(/=+$/, "")) return null;
  return row;
}

route("POST", "/api/subscription/status", async (req, env) => {
  const row = await ownSubscription(req, env);
  return json({ exists: !!row, active: row ? row.active === 1 : false });
});

route("POST", "/api/subscription/pause", async (req, env) => {
  const row = await ownSubscription(req, env);
  if (!row) throw new HttpError(404, "Subscription not found");
  await env.DB.prepare("UPDATE subscriptions SET active = 0, updated_at = ? WHERE id = ?").bind(now(), row.id).run();
  return json({ ok: true, active: false });
});

route("POST", "/api/subscription/resume", async (req, env) => {
  const row = await ownSubscription(req, env);
  if (!row) throw new HttpError(404, "Subscription not found");
  await env.DB.prepare("UPDATE subscriptions SET active = 1, updated_at = ? WHERE id = ?").bind(now(), row.id).run();
  return json({ ok: true, active: true });
});

route("POST", "/api/subscription/delete", async (req, env) => {
  const row = await ownSubscription(req, env);
  if (row) {
    await env.DB.prepare("DELETE FROM subscriptions WHERE id = ?").bind(row.id).run();
    await addLog(env, { level: "info", kind: "subscription", message: `Subscriber #${row.id} unsubscribed permanently` });
  }
  return json({ ok: true, deleted: !!row });
});

// ---------------------------------------------------------------- admin API

route("POST", "/api/admin/login", async (req, env) => login(req, env, await readJson(req, 1024)));
route("POST", "/api/admin/logout", async (req, env) => logout(req, env));
route("GET", "/api/admin/session", async (req, env) => {
  // 200 either way so a logged-out visit to /admin doesn't log a console error.
  try { await requireAdmin(req, env); return json({ authenticated: true }); }
  catch (e) { if (e instanceof HttpError && e.status === 401) return json({ authenticated: false }); throw e; }
});

route("GET", "/api/admin/overview", async (_req, env) => {
  const [c, s, last24] = await Promise.all([
    counts(env),
    getSettings(env),
    env.DB.prepare("SELECT COALESCE(SUM(sent),0) AS sent, COALESCE(SUM(failed),0) AS failed, COALESCE(SUM(removed),0) AS removed FROM logs WHERE created_at > ? AND kind IN ('cron','test')")
      .bind(now() - 86400).first<{ sent: number; failed: number; removed: number }>(),
  ]);
  return json({
    subscribers: c,
    totals: { sent: Number(s.total_sent) || 0, failed: Number(s.total_failed) || 0 },
    last24h: last24,
    lastRunAt: Number(s.last_run_at) || null,
    settings: { title: s.title, body: s.body, icon: s.icon, badge: s.badge, image: s.image, url: s.url, enabled: s.enabled === "1" },
    vapidConfigured: !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
  });
}, true);

route("PUT", "/api/admin/settings", async (req, env) => {
  const b = await readJson(req, 4096);
  const update: Record<string, string> = {};
  if ("title" in b) update.title = cleanText(b.title, 80, "Title");
  if ("body" in b) update.body = cleanText(b.body, 240, "Body");
  if ("icon" in b) update.icon = cleanUrl(b.icon, "Icon");
  if ("badge" in b) update.badge = cleanUrl(b.badge, "Badge");
  if ("image" in b) update.image = cleanUrl(b.image, "Image", true);
  if ("url" in b) update.url = cleanUrl(b.url, "Click URL");
  if ("enabled" in b) {
    if (typeof b.enabled !== "boolean") throw new HttpError(400, "enabled must be boolean");
    update.enabled = b.enabled ? "1" : "0";
  }
  if (!Object.keys(update).length) throw new HttpError(400, "Nothing to update");
  await setSettings(env, update);
  await addLog(env, {
    level: "info", kind: "admin",
    message: "enabled" in update && Object.keys(update).length === 1 ? `Periodic sending ${update.enabled === "1" ? "enabled" : "disabled"}` : "Notification settings updated",
    details: update,
  });
  return json({ ok: true });
}, true);

route("POST", "/api/admin/test", async (req, env) => {
  await enforceRateLimit(env, req, "admintest", 6, 60);
  const b = await readJson<{ subscriptionId?: unknown }>(req, 512);
  const s = await getSettings(env);
  let rows;
  if (b.subscriptionId !== undefined) {
    const id = Number(b.subscriptionId);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Invalid subscriptionId");
    rows = (await env.DB.prepare("SELECT id, endpoint, p256dh, auth, failure_count FROM subscriptions WHERE id = ?").bind(id).all()).results;
    if (!rows.length) throw new HttpError(404, "Subscription not found");
  } else {
    rows = (await env.DB.prepare("SELECT id, endpoint, p256dh, auth, failure_count FROM subscriptions WHERE active = 1 ORDER BY id LIMIT ?")
      .bind(Math.max(1, Math.min(10000, Number(env.MAX_PUSH_PER_RUN) || 500))).all()).results;
    if (!rows.length) throw new HttpError(409, "No active subscribers to send to");
  }
  const summary = await deliver(env, rows as never, buildPayload(s, { test: true }), "test", b.subscriptionId !== undefined ? `Test to #${b.subscriptionId}` : "Test broadcast");
  return json({ ok: true, summary });
}, true);

route("GET", "/api/admin/subscriptions", async (req, env) => {
  const u = new URL(req.url);
  const page = Math.max(1, Math.min(100000, Number(u.searchParams.get("page")) || 1));
  const size = 25;
  const [{ results }, total] = await Promise.all([
    env.DB.prepare(
      `SELECT id, endpoint, user_agent, active, created_at, last_success_at, failure_count, sent_count
       FROM subscriptions ORDER BY id DESC LIMIT ? OFFSET ?`,
    ).bind(size, (page - 1) * size).all<{ endpoint: string }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM subscriptions").first<{ n: number }>(),
  ]);
  return json({
    page, pageSize: size, total: total?.n ?? 0,
    items: results.map((r) => {
      // Never expose full endpoints/keys, only the push service host and a short tail.
      const e = new URL(r.endpoint);
      return { ...r, endpoint: undefined, service: e.hostname, endpointTail: "…" + r.endpoint.slice(-10) };
    }),
  });
}, true);

route("DELETE", "/api/admin/subscriptions/:id", async (_req, env, p) => {
  const id = Number(p.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Invalid id");
  const r = await env.DB.prepare("DELETE FROM subscriptions WHERE id = ?").bind(id).run();
  if (!r.meta.changes) throw new HttpError(404, "Subscription not found");
  await addLog(env, { level: "info", kind: "admin", message: `Admin removed subscription #${id}` });
  return json({ ok: true });
}, true);

route("GET", "/api/admin/logs", async (req, env) => {
  const u = new URL(req.url);
  const level = u.searchParams.get("level");
  const lv = level && ["info", "warn", "error"].includes(level) ? level : null;
  const { results } = await (lv
    ? env.DB.prepare("SELECT * FROM logs WHERE level = ? ORDER BY id DESC LIMIT 200").bind(lv)
    : env.DB.prepare("SELECT * FROM logs ORDER BY id DESC LIMIT 200")).all();
  return json({ items: results });
}, true);

// ---------------------------------------------------------------- entry points

async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  for (const r of routes) {
    const m = url.pathname.match(r.pattern);
    if (!m) continue;
    if (r.method !== req.method) continue;
    if (r.admin) await requireAdmin(req, env);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    return r.handler(req, env, params);
  }
  if (routes.some((r) => r.pattern.test(url.pathname))) throw new HttpError(405, "Method not allowed");
  throw new HttpError(404, "Not found");
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return serveStatic(req);
    // No CORS headers are ever sent: browsers on other origins cannot read or (with JSON bodies) write this API.
    if (req.method === "OPTIONS") return new Response(null, { status: 405 });
    try {
      return await handleApi(req, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error("API error", e);
      return json({ error: "Internal error" }, 500);
    }
  },

  async scheduled(controller, env): Promise<void> {
    // Awaited (not waitUntil) so a failure marks the Cron invocation as failed in the dashboard.
    const summary = await runScheduled(env, controller.cron);
    console.log("cron run", summary ? JSON.stringify(summary) : "skipped (periodic sending disabled)");
  },
} satisfies ExportedHandler<Env>;
