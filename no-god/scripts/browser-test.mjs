// Browser test (Playwright Chromium) against `wrangler dev`:
//  1. Landing page renders on desktop + phone sizes with zero console errors and no horizontal overflow.
//  2. Subscribe UI flow: enable → (cron delivers) → pause → resume → unsubscribe, through the real API.
//     Headless Chromium cannot reach FCM, so PushManager is pointed at the local mock push service,
//     which verifies VAPID and decrypts the payload exactly like a real push service would.
//  3. The real service worker (public/sw.js) receives a push event and shows the notification.
//  4. Admin UI: login, edit message, toggle sending, test send, logs.
// Requires: wrangler dev running with .dev.vars (DEV_ALLOW_LOCAL_PUSH=true); Playwright installed.
//   node scripts/browser-test.mjs [screenshotDir]
import { createECDH, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { startMockPush, registerSubscriber, mockEndpoint, received } from "./mock-push-server.mjs";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const BASE = process.env.BASE_URL || "http://127.0.0.1:8787";
const SHOTS = process.argv[2] || join(tmpdir(), "nogod-shots");
mkdirSync(SHOTS, { recursive: true });
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ||
  (readFileSync(new URL("../.dev.vars", import.meta.url), "utf8").match(/^ADMIN_PASSWORD=(.*)$/m) || [])[1]?.trim();

let passed = 0; const failures = [];
const check = (name, cond, extra) => {
  if (cond) { passed++; console.log("  \x1b[32m✓\x1b[0m", name); }
  else { failures.push(name); console.log("  \x1b[31m✗\x1b[0m", name, extra !== undefined ? JSON.stringify(extra) : ""); }
};
const cron = () => fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("*/10 * * * *")}`).then((r) => r.text());
const watchConsole = (page, sink) => {
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") sink.push(`${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on("pageerror", (e) => sink.push(`pageerror: ${e.message}`));
};

const cfg = await (await fetch(`${BASE}/api/config`)).json();
const server = await startMockPush({ vapidPublicKey: cfg.vapidPublicKey });
const browser = await chromium.launch();

// ---------------------------------------------------------------- 1. layout
console.log("\nLayout & console");
for (const [name, opts] of [
  ["desktop", { viewport: { width: 1440, height: 900 } }],
  ["iphone", devices["iPhone 13"]],
  ["android", devices["Pixel 7"]],
]) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: "no-preference" });
  const page = await ctx.newPage();
  const errs = []; watchConsole(page, errs);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(2600); // hero intro animation
  await page.screenshot({ path: join(SHOTS, `landing-${name}-hero.png`) });
  // scroll through so every whileInView section reveals
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(120); }
  await page.waitForTimeout(900);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${name}: no horizontal overflow`, overflow <= 0, overflow);
  check(`${name}: zero console errors/warnings`, errs.length === 0, errs);
  check(`${name}: live stats rendered from API`, /^\d/.test((await page.textContent('[data-testid="stat-subscribers"]')) || ""));
  for (const id of ["notify", "quotes", "questions"]) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded(); await page.waitForTimeout(900);
    await page.locator(`#${id}`).screenshot({ path: join(SHOTS, `landing-${name}-${id}.png`) });
  }
  if (name !== "desktop") {
    const small = await page.$$eval("#notify button", (bs) => bs.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).length);
    check(`${name}: notification buttons ≥ 44px tall`, small === 0, small);
  }
  await ctx.close();
}

// ---------------------------------------------------------------- 2. subscribe flow
console.log("\nSubscribe UI flow");
{
  const ecdh = createECDH("prime256v1"); ecdh.generateKeys();
  const auth = randomBytes(16).toString("base64url");
  registerSubscriber("browser", ecdh, auth);
  const fake = { endpoint: mockEndpoint("browser"), p256dh: ecdh.getPublicKey().toString("base64url"), auth };

  // Persistent (non-incognito) profile: incognito contexts force Notification.permission = "denied".
  const profile = join(tmpdir(), `nogod-flow-${process.pid}`);
  const { defaultBrowserType: _d, ...pixel } = devices["Pixel 7"];
  const ctx = await chromium.launchPersistentContext(profile, pixel);
  await ctx.grantPermissions(["notifications"], { origin: BASE });
  // Point PushManager at the mock push service (headless Chromium has no FCM access).
  await ctx.addInitScript((f) => {
    let current = null;
    const dec = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)).buffer;
    const make = (key) => ({
      endpoint: f.endpoint, expirationTime: null, options: { applicationServerKey: key, userVisibleOnly: true },
      getKey: (n) => dec(n === "auth" ? f.auth : f.p256dh),
      toJSON: () => ({ endpoint: f.endpoint, expirationTime: null, keys: { p256dh: f.p256dh, auth: f.auth } }),
      unsubscribe: async () => { current = null; sessionStorage.removeItem("__fakeSub"); window.__unsubscribed = true; return true; },
    });
    if (sessionStorage.getItem("__fakeSub")) current = make(null); // a real browser keeps its subscription across reloads
    // Headless Chromium reports Notification.permission = "denied" even when granted (Permissions API says "granted").
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    Notification.requestPermission = async () => { window.__permissionAsked = (window.__permissionAsked || 0) + 1; return "granted"; };
    PushManager.prototype.subscribe = async function (o) { window.__subscribeCalls = (window.__subscribeCalls || 0) + 1; current ??= make(o.applicationServerKey.buffer ?? o.applicationServerKey); sessionStorage.setItem("__fakeSub", "1"); return current; };
    PushManager.prototype.getSubscription = async function () { return current; };
  }, fake);
  const page = await ctx.newPage();
  const errs = []; watchConsole(page, errs);
  await page.goto(BASE + "/#notify", { waitUntil: "networkidle" });
  const panel = page.locator('[data-testid="notify-panel"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="notify-panel"]')?.dataset.state === "idle");
  const before = Number((await page.textContent('[data-testid="stat-subscribers"]')).replace(/\D/g, ""));
  check("initial state: not subscribed", (await panel.getAttribute("data-state")) === "idle");
  check("permission is NOT requested before the user clicks", await page.evaluate(() => !window.__permissionAsked));

  await page.click('[data-testid="enable"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="notify-panel"]')?.dataset.state === "active", null, { timeout: 10000 });
  check("click enable → permission requested → subscribed → active", await page.evaluate(() => window.__permissionAsked === 1 && window.__subscribeCalls === 1));
  await page.waitForTimeout(400);
  const after = Number((await page.textContent('[data-testid="stat-subscribers"]')).replace(/\D/g, ""));
  check("public subscriber counter increments", after === before + 1, { before, after });
  await panel.screenshot({ path: join(SHOTS, "flow-active.png") });

  let mark = received.length; await cron();
  const got = received.slice(mark).find((r) => r.id === "browser");
  check("cron delivers «خرب الله» to the browser's subscription", got?.ok && got.payload.body === "خرب الله", got);

  // pressing enable on a fresh page load must not create a 2nd row
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector('[data-testid="notify-panel"]')?.dataset.state === "active");
  check("state survives reload (still active, no duplicate)", Number((await page.textContent('[data-testid="stat-subscribers"]')).replace(/\D/g, "")) === after);

  await page.click('[data-testid="pause"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="notify-panel"]')?.dataset.state === "paused");
  mark = received.length; await cron();
  check("pause → cron skips this device", !received.slice(mark).some((r) => r.id === "browser"));

  await page.click('[data-testid="resume"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="notify-panel"]')?.dataset.state === "active");
  check("resume → active", true);

  await page.click('[data-testid="unsubscribe"]');
  check("unsubscribe asks for confirmation", (await page.textContent('[data-testid="unsubscribe"]')).includes("للتأكيد"));
  await page.click('[data-testid="unsubscribe"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="notify-panel"]')?.dataset.state === "idle");
  check("unsubscribe → idle and browser subscription removed", await page.evaluate(() => window.__unsubscribed === true));
  await page.waitForTimeout(300);
  check("counter back to previous value", Number((await page.textContent('[data-testid="stat-subscribers"]')).replace(/\D/g, "")) === before);
  mark = received.length; await cron();
  check("cron no longer sends to it", !received.slice(mark).some((r) => r.id === "browser"));
  check("flow: zero console errors", errs.length === 0, errs);
  await ctx.close();
  rmSync(profile, { recursive: true, force: true });
}

// ---------------------------------------------------------------- 3. service worker push
console.log("\nService worker push → notification");
{
  const dir = join(tmpdir(), `nogod-sw-${process.pid}`);
  const ctx = await chromium.launchPersistentContext(dir, {});
  await ctx.grantPermissions(["notifications"], { origin: BASE });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await ctx.newCDPSession(page);
  const regs = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => regs.push(...e.registrations));
  await cdp.send("ServiceWorker.enable");
  await page.waitForTimeout(500);
  const reg = regs.find((r) => r.scopeURL.startsWith(BASE) && !r.isDeleted);
  check("sw.js registered with scope /", !!reg, regs);
  // Headless Chromium hard-denies notification display, so record the exact showNotification() call
  // the real sw.js push handler makes for a real push event dispatched by the browser (CDP).
  const sw = ctx.serviceWorkers().find((w) => w.url().endsWith("/sw.js")) || await ctx.waitForEvent("serviceworker");
  await sw.evaluate(() => {
    self.__shown = [];
    ServiceWorkerRegistration.prototype.showNotification = async function (title, options) { self.__shown.push({ title, ...options }); };
  });
  const payload = { title: "NO GOD", body: "خرب الله", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", image: "/icons/notification-banner.png", url: "/#quotes", tag: "nogod" };
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(BASE).origin + "/", registrationId: reg.registrationId, data: JSON.stringify(payload) });
  await page.waitForTimeout(800);
  let shown = await sw.evaluate(() => self.__shown);
  check("push event → sw.js calls showNotification(«NO GOD», «خرب الله»)", shown.length === 1 && shown[0].title === "NO GOD" && shown[0].body === "خرب الله", shown);
  check("notification carries icon, badge, image and click URL", shown[0]?.icon === "/icons/icon-192.png" && shown[0]?.badge === "/icons/badge-96.png" && shown[0]?.image === "/icons/notification-banner.png" && shown[0]?.data.url === new URL("/#quotes", BASE).href, shown[0]);
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(BASE).origin + "/", registrationId: reg.registrationId, data: "not json" });
  await page.waitForTimeout(600);
  shown = await sw.evaluate(() => self.__shown);
  check("malformed push still shows a fallback notification", shown.length === 2 && shown[1].title === "NO GOD" && shown[1].body === "not json", shown[1]);
  const manifest = await page.evaluate(async () => (await fetch("/manifest.json")).json());
  check("manifest: standalone + 192/512/maskable icons", manifest.display === "standalone" && manifest.icons.some((i) => i.purpose === "maskable") && manifest.icons.some((i) => i.sizes === "512x512"));
  await ctx.close();
  rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------- 4. admin UI
console.log("\nAdmin UI");
{
  // one subscriber so the admin has something to show / test
  const ecdh = createECDH("prime256v1"); ecdh.generateKeys();
  const auth = randomBytes(16).toString("base64url");
  registerSubscriber("admin-ui", ecdh, auth);
  await fetch(`${BASE}/api/subscribe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: { endpoint: mockEndpoint("admin-ui"), keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth } } }) });

  for (const [name, opts] of [["desktop", { viewport: { width: 1280, height: 860 } }], ["phone", devices["iPhone 13"]]]) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errs = []; watchConsole(page, errs);
    await page.goto(BASE + "/admin", { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="login-form"]');
    await page.screenshot({ path: join(SHOTS, `admin-${name}-login.png`) });
    await page.fill("#pw", "definitely-wrong-pw");
    await page.click('button[type="submit"]');
    await page.waitForSelector('[role="alert"]');
    check(`${name}: wrong password rejected in UI`, true);
    await page.fill("#pw", ADMIN_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForSelector('[data-testid="admin-active"]');
    check(`${name}: login → dashboard with real counts`, /^\d+$/.test((await page.textContent('[data-testid="admin-active"]')) || ""));
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(SHOTS, `admin-${name}-overview.png`), fullPage: true });

    if (name === "desktop") {
      let mark = received.length;
      await page.click('[data-testid="test-all"]');
      await page.waitForSelector('[data-testid="test-summary"]');
      check("test send button delivers", received.slice(mark).some((r) => r.id === "admin-ui" && r.ok && r.payload.test === true));

      await page.click('[data-testid="toggle-enabled"]');
      await page.waitForFunction(() => document.querySelector('[data-testid="enabled-label"]')?.textContent === "متوقف");
      mark = received.length; await cron();
      check("toggle off from UI → cron sends nothing", received.length === mark);
      await page.click('[data-testid="toggle-enabled"]');
      await page.waitForFunction(() => document.querySelector('[data-testid="enabled-label"]')?.textContent === "يعمل");

      await page.click('[data-testid="tab-message"]');
      await page.fill('[data-testid="body-input"]', "تجربة من الواجهة");
      await page.click('[data-testid="save-message"]');
      await page.waitForSelector('[data-testid="toast"]');
      await page.screenshot({ path: join(SHOTS, "admin-desktop-message.png") });
      const pub = await (await fetch(`${BASE}/api/config`)).json();
      check("message edited from UI is live", pub.preview.body === "تجربة من الواجهة");
      mark = received.length; await cron();
      check("cron uses the edited text", received.slice(mark).some((r) => r.payload?.body === "تجربة من الواجهة"));
      await page.fill('[data-testid="body-input"]', "خرب الله");
      await page.click('[data-testid="save-message"]');
      await page.waitForTimeout(500);

      await page.click('[data-testid="tab-subs"]');
      await page.waitForSelector('[data-testid="subs-list"] > div');
      await page.screenshot({ path: join(SHOTS, "admin-desktop-subs.png") });
      const row = page.locator('[data-testid="subs-list"] > div').first();
      const del = row.locator('[data-testid^="del-"]');
      await del.click(); await del.click();
      await page.waitForSelector('[data-testid="toast"]');
      check("delete subscription from UI", (await (await fetch(`${BASE}/api/stats`)).json()).subscribers === 0);

      await page.click('[data-testid="tab-logs"]');
      await page.waitForSelector('[data-testid="logs-list"] > div');
      await page.screenshot({ path: join(SHOTS, "admin-desktop-logs.png") });
      check("logs tab lists entries", (await page.locator('[data-testid="logs-list"] > div').count()) > 3);
      await page.click('[data-testid="logout"]');
      await page.waitForSelector('[data-testid="login-form"]');
      check("logout returns to login", true);
    }
    check(`${name}: admin zero console errors`, errs.filter((e) => !/401|Unauthorized/.test(e)).length === 0, errs);
    await ctx.close();
  }
}

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failures.length} failed — screenshots in ${SHOTS}`);
process.exit(failures.length ? 1 : 0);
