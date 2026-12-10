import type { Env } from "./env";
import { HttpError, clientIp, json, now, randomToken, safeEqual, sha256Hex, rateLimit } from "./util";
import { addLog } from "./db";

const COOKIE = "__Host-nogod_admin";
const SESSION_TTL = 12 * 3600;

function getCookie(req: Request, name: string): string | null {
  const header = req.headers.get("Cookie") ?? "";
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}

/** Throws 401 unless the request carries a valid, unexpired admin session. */
export async function requireAdmin(req: Request, env: Env): Promise<void> {
  // CSRF: state-changing requests must be same-origin and carry our custom header
  // (cannot be sent cross-site without a CORS preflight, which we never grant). Cookie is SameSite=Strict too.
  if (req.method !== "GET" && req.method !== "HEAD") {
    if (req.headers.get("X-NoGod-Admin") !== "1") throw new HttpError(403, "Missing CSRF header");
    const origin = req.headers.get("Origin");
    if (origin && origin !== new URL(req.url).origin) throw new HttpError(403, "Cross-origin request rejected");
  }
  const token = getCookie(req, COOKIE);
  if (!token || token.length > 100) throw new HttpError(401, "Not authenticated");
  const row = await env.DB.prepare("SELECT expires_at FROM admin_sessions WHERE token_hash = ?").bind(await sha256Hex(token)).first<{ expires_at: number }>();
  if (!row || row.expires_at < now()) throw new HttpError(401, "Session expired");
}

export async function login(req: Request, env: Env, body: Record<string, unknown>): Promise<Response> {
  if (req.headers.get("X-NoGod-Admin") !== "1") throw new HttpError(403, "Missing CSRF header");
  const ip = clientIp(req);
  // Brute-force protection: 5 attempts / 15 min per IP, 30 / hour globally.
  if (!(await rateLimit(env, `login:${ip}`, 5, 900)) || !(await rateLimit(env, "login:global", 30, 3600))) {
    throw new HttpError(429, "Too many login attempts. Try again later.");
  }
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12) {
    throw new HttpError(503, "Admin password is not configured (wrangler secret put ADMIN_PASSWORD, min 12 chars)");
  }
  const password = typeof body.password === "string" ? body.password.slice(0, 256) : "";
  if (!(await safeEqual(password, env.ADMIN_PASSWORD))) {
    await addLog(env, { level: "warn", kind: "admin", message: "Failed admin login", details: { ip } });
    throw new HttpError(401, "Wrong password");
  }
  const token = randomToken(32);
  await env.DB.prepare("INSERT INTO admin_sessions (token_hash, created_at, expires_at, ip) VALUES (?, ?, ?, ?)")
    .bind(await sha256Hex(token), now(), now() + SESSION_TTL, ip).run();
  await addLog(env, { level: "info", kind: "admin", message: "Admin signed in", details: { ip } });
  return json({ ok: true }, 200, {
    "Set-Cookie": `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL}`,
  });
}

export async function logout(req: Request, env: Env): Promise<Response> {
  const token = getCookie(req, COOKIE);
  if (token) await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
}
