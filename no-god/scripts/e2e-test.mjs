// End-to-end test of the real Worker (wrangler dev) + local D1 + the Cron `scheduled()` handler.
// Push delivery goes to a local mock push service that independently VERIFIES the VAPID JWT
// and DECRYPTS the aes128gcm payload with each subscriber's private key.
//
//   Terminal 1:  npm run db:migrate:local && npx wrangler dev   (needs .dev.vars with DEV_ALLOW_LOCAL_PUSH=true)
//   Terminal 2:  npm run test:e2e
import { createECDH, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { startMockPush, registerSubscriber, mockEndpoint, received } from "./mock-push-server.mjs";

const BASE = process.env.BASE_URL || "http://127.0.0.1:8787";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ||
  (readFileSync(new URL("../.dev.vars", import.meta.url), "utf8").match(/^ADMIN_PASSWORD=(.*)$/m) || [])[1]?.trim();
const DEFAULT_BODY = "خرب الله";

let passed = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { passed++; console.log("  \x1b[32m✓\x1b[0m", name); }
  else { failures.push(name); console.log("  \x1b[31m✗\x1b[0m", name, extra !== undefined ? JSON.stringify(extra) : ""); }
}

async function call(path, { method = "GET", json, headers = {}, cookie } = {}) {
  const h = { ...headers };
  if (json !== undefined) h["Content-Type"] = "application/json";
  if (cookie) h.Cookie = cookie;
  const res = await fetch(BASE + path, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : undefined });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, headers: res.headers };
}
const admin = (cookie) => ({ cookie, headers: { "X-NoGod-Admin": "1" } });
const cron = () => fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("*/10 * * * *")}`).then((r) => r.text());

function makeSub(id, behaviour = "ok") {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16).toString("base64url");
  registerSubscriber(id, ecdh, auth, behaviour);
  return { endpoint: mockEndpoint(id), keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth } };
}
const since = (n) => received.slice(n);

console.log("Resetting local rate-limit table…");
execFileSync("npx", ["wrangler", "d1", "execute", "no-god", "--local", "--command",
  "DELETE FROM rate_limits; DELETE FROM subscriptions; UPDATE settings SET value='1' WHERE key='enabled'; UPDATE settings SET value='" + DEFAULT_BODY + "' WHERE key='body'; UPDATE settings SET value='NO GOD' WHERE key='title';"],
  { stdio: "ignore", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });

const cfg = (await call("/api/config")).body;
check("GET /api/config exposes only the VAPID public key", typeof cfg.vapidPublicKey === "string" && !JSON.stringify(cfg).includes("PRIVATE"));
const server = await startMockPush({ vapidPublicKey: cfg.vapidPublicKey });

console.log("\nSubscriptions");
const A = makeSub("alice"), B = makeSub("bob"), C = makeSub("carol", "gone");
const before = (await call("/api/stats")).body;
for (const [n, s] of [["A", A], ["B", B], ["C", C]]) {
  const r = await call("/api/subscribe", { method: "POST", json: { subscription: s } });
  check(`subscribe ${n} → 201 created`, r.status === 201 && r.body.created === true, r);
}
const dup = await call("/api/subscribe", { method: "POST", json: { subscription: A } });
check("re-subscribing the same device does not duplicate (200, created:false)", dup.status === 200 && dup.body.created === false, dup);
let stats = (await call("/api/stats")).body;
check("stats count 3 real subscribers", stats.subscribers === 3, stats);

check("rejects non-push-service endpoint (SSRF guard)",
  (await call("/api/subscribe", { method: "POST", json: { subscription: { ...A, endpoint: "https://evil.example.com/x" } } })).status === 400);
check("rejects malformed p256dh",
  (await call("/api/subscribe", { method: "POST", json: { subscription: { ...A, keys: { ...A.keys, p256dh: "abc" } } } })).status === 400);
check("rejects non-JSON content type", (await call("/api/subscribe", { method: "POST", headers: { "Content-Type": "text/plain" } })).status === 415);

console.log("\nCron trigger (*/10 * * * *)");
let mark = received.length;
await cron();
let got = since(mark);
const okA = got.find((r) => r.id === "alice" && r.ok), okB = got.find((r) => r.id === "bob" && r.ok);
check("cron delivered to A and B", !!okA && !!okB, got.map((r) => [r.id, r.ok, r.error]));
check(`payload decrypts to body «${DEFAULT_BODY}» / title NO GOD`, okA?.payload.body === DEFAULT_BODY && okA?.payload.title === "NO GOD", okA?.payload);
check("VAPID JWT verified (aud = push origin, sub mailto/https, exp ≤ 24h)",
  okA?.jwt.aud === "http://127.0.0.1:8899" && okA.jwt.exp - Date.now() / 1000 <= 86400, okA?.jwt);
check("headers: aes128gcm, TTL, Urgency", okA?.headers["content-encoding"] === "aes128gcm" && !!okA.headers.ttl && okA.headers.urgency === "high");
stats = (await call("/api/stats")).body;
check("expired subscription (410) removed from D1", stats.subscribers === 2, stats);
check("totalSent counter increased by 2", stats.totalSent - before.totalSent === 2, { before: before.totalSent, after: stats.totalSent });
check("lastRunAt recorded", !!stats.lastRunAt);

console.log("\nSubscriber self-service");
const own = (s) => ({ endpoint: s.endpoint, auth: s.keys.auth });
check("status requires the device's auth secret", (await call("/api/subscription/status", { method: "POST", json: { endpoint: A.endpoint, auth: "AAAAAAAAAAAAAAAAAAAAAA" } })).body.exists === false);
check("status A = active", (await call("/api/subscription/status", { method: "POST", json: own(A) })).body.active === true);
check("pause A", (await call("/api/subscription/pause", { method: "POST", json: own(A) })).body.active === false);
mark = received.length; await cron(); got = since(mark);
check("paused A receives nothing, B still receives", !got.some((r) => r.id === "alice") && got.some((r) => r.id === "bob" && r.ok), got.map((r) => r.id));
check("resume A", (await call("/api/subscription/resume", { method: "POST", json: own(A) })).body.active === true);

console.log("\nAdmin security");
check("admin API without session → 401", (await call("/api/admin/overview")).status === 401);
check("login without CSRF header → 403", (await call("/api/admin/login", { method: "POST", json: { password: ADMIN_PASSWORD } })).status === 403);
check("wrong password → 401", (await call("/api/admin/login", { method: "POST", json: { password: "wrong-password-123" }, ...admin() })).status === 401);
const login = await call("/api/admin/login", { method: "POST", json: { password: ADMIN_PASSWORD }, ...admin() });
const setCookie = login.headers.get("set-cookie") || "";
check("correct password → session cookie (HttpOnly, Secure, SameSite=Strict)", login.status === 200 && /HttpOnly/.test(setCookie) && /Secure/.test(setCookie) && /SameSite=Strict/.test(setCookie));
const cookie = setCookie.split(";")[0];
check("forged cookie → 401", (await call("/api/admin/overview", { cookie: "__Host-nogod_admin=forged" })).status === 401);
check("state change without CSRF header → 403", (await call("/api/admin/settings", { method: "PUT", json: { body: "x" }, cookie })).status === 403);
check("cross-origin state change → 403", (await call("/api/admin/settings", { method: "PUT", json: { body: "x" }, cookie, headers: { "X-NoGod-Admin": "1", Origin: "https://evil.example" } })).status === 403);
check("rejects javascript: URL", (await call("/api/admin/settings", { method: "PUT", json: { url: "javascript:alert(1)" }, ...admin(cookie) })).status === 400);
check("rejects over-long title", (await call("/api/admin/settings", { method: "PUT", json: { title: "x".repeat(81) }, ...admin(cookie) })).status === 400);

console.log("\nAdmin features");
const ov = (await call("/api/admin/overview", admin(cookie))).body;
check("overview: real counts", ov.subscribers.active === 2 && ov.totals.sent === stats.totalSent + 1, ov.subscribers);
check("update title/body", (await call("/api/admin/settings", { method: "PUT", json: { title: "NO GOD ∴", body: "نص من لوحة الإدارة" }, ...admin(cookie) })).status === 200);
mark = received.length;
const t = await call("/api/admin/test", { method: "POST", json: {}, ...admin(cookie) });
got = since(mark);
check("test broadcast delivers the NEW text to both", t.body.summary?.sent === 2 && got.every((r) => r.ok && r.payload.body === "نص من لوحة الإدارة" && r.payload.test === true), t.body);
const subs = (await call("/api/admin/subscriptions", admin(cookie))).body;
check("subscription list hides endpoints/keys", subs.items.length === 2 && !JSON.stringify(subs).includes("/push/alice") && !JSON.stringify(subs).includes(A.keys.auth));
const bobId = subs.items.find((s) => s.endpointTail.endsWith("bob"))?.id;
mark = received.length;
const t1 = await call("/api/admin/test", { method: "POST", json: { subscriptionId: bobId }, ...admin(cookie) });
check("test to a single subscription", t1.body.summary?.sent === 1 && since(mark).length === 1 && since(mark)[0].id === "bob");
check("disable periodic sending", (await call("/api/admin/settings", { method: "PUT", json: { enabled: false }, ...admin(cookie) })).status === 200);
mark = received.length; await cron();
check("cron sends nothing while disabled", since(mark).length === 0);
await call("/api/admin/settings", { method: "PUT", json: { enabled: true, title: "NO GOD", body: DEFAULT_BODY }, ...admin(cookie) });
mark = received.length; await cron();
check("re-enabled: cron sends the restored text", since(mark).length === 2 && since(mark).every((r) => r.payload.body === DEFAULT_BODY));
check("admin deletes a subscription", (await call(`/api/admin/subscriptions/${bobId}`, { method: "DELETE", ...admin(cookie) })).status === 200);
check("deleting again → 404", (await call(`/api/admin/subscriptions/${bobId}`, { method: "DELETE", ...admin(cookie) })).status === 404);
const logs = (await call("/api/admin/logs", admin(cookie))).body.items;
check("logs record cron runs, removals, admin actions and failed logins",
  logs.some((l) => l.kind === "cron" && l.removed === 1) && logs.some((l) => l.kind === "admin" && /removed subscription/.test(l.message)) && logs.some((l) => /Failed admin login/.test(l.message)));
check("error-level filter works", (await call("/api/admin/logs?level=warn", admin(cookie))).body.items.every((l) => l.level === "warn"));

console.log("\nUnsubscribe & logout");
check("A unsubscribes permanently", (await call("/api/subscription/delete", { method: "POST", json: own(A) })).body.deleted === true);
check("stats back to 0", (await call("/api/stats")).body.subscribers === 0);
await call("/api/admin/logout", { method: "POST", ...admin(cookie) });
check("session invalid after logout", (await call("/api/admin/overview", { cookie })).status === 401);

console.log("\nRate limiting");
let codes = [];
for (let i = 0; i < 6; i++) codes.push((await call("/api/admin/login", { method: "POST", json: { password: "nope-nope-nope" }, ...admin() })).status);
check("login brute force is throttled (429)", codes.includes(429), codes);

server.close();
execFileSync("npx", ["wrangler", "d1", "execute", "no-god", "--local", "--command", "DELETE FROM rate_limits"], { stdio: "ignore", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
