import type { Env } from "./env";
import { b64uDecode } from "./webpush";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS, ...extra },
  });
}

export const now = () => Math.floor(Date.now() / 1000);

export function clientIp(req: Request): string {
  return req.headers.get("CF-Connecting-IP") ?? req.headers.get("X-Forwarded-For")?.split(",")[0].trim() ?? "local";
}

/** Reads a JSON body with a hard size cap. */
export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 8192): Promise<T> {
  const ct = req.headers.get("Content-Type") ?? "";
  if (!ct.toLowerCase().startsWith("application/json")) throw new HttpError(415, "Content-Type must be application/json");
  const declared = Number(req.headers.get("Content-Length") ?? "0");
  if (declared > maxBytes) throw new HttpError(413, "Body too large");
  const buf = await req.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new HttpError(413, "Body too large");
  try {
    const v = JSON.parse(new TextDecoder().decode(buf));
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v as T;
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}

/** Fixed-window rate limiter stored in D1. Returns true when the request is allowed. */
export async function rateLimit(env: Env, key: string, limit: number, windowSec: number): Promise<boolean> {
  const t = now();
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT(key) DO UPDATE SET
       count        = CASE WHEN rate_limits.window_start <= ?2 - ?3 THEN 1  ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start <= ?2 - ?3 THEN ?2 ELSE rate_limits.window_start END
     RETURNING count`,
  ).bind(key, t, windowSec).first<{ count: number }>();
  return (row?.count ?? 1) <= limit;
}

export async function enforceRateLimit(env: Env, req: Request, bucket: string, limit: number, windowSec: number) {
  if (!(await rateLimit(env, `${bucket}:${clientIp(req)}`, limit, windowSec))) {
    throw new HttpError(429, "Too many requests — slow down");
  }
}

// ---------- input validation ----------

// Hosts of the browser push services. Endpoints are attacker-controlled input, so the Worker
// only ever POSTs to these (prevents using the cron as an SSRF / request amplifier).
const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",          // Chrome, Edge (Android), Opera, Samsung…
  "push.services.mozilla.com",   // Firefox
  "push.apple.com",              // Safari / iOS (web.push.apple.com)
  "notify.windows.com",          // Edge on Windows (WNS)
];

export function validateEndpoint(env: Env, endpoint: unknown): string {
  if (typeof endpoint !== "string" || endpoint.length > 1024) throw new HttpError(400, "Invalid endpoint");
  let u: URL;
  try { u = new URL(endpoint); } catch { throw new HttpError(400, "Invalid endpoint"); }
  if (env.DEV_ALLOW_LOCAL_PUSH === "true" && u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost")) return u.toString();
  if (u.protocol !== "https:" || u.username || u.password || u.port) throw new HttpError(400, "Invalid endpoint");
  const host = u.hostname.toLowerCase();
  if (!PUSH_HOST_SUFFIXES.some((s) => host === s || host.endsWith("." + s))) throw new HttpError(400, "Unsupported push service");
  return u.toString();
}

export function validateKey(value: unknown, bytes: number, name: string): string {
  if (typeof value !== "string" || value.length > 200) throw new HttpError(400, `Invalid ${name}`);
  let raw: Uint8Array;
  try { raw = b64uDecode(value); } catch { throw new HttpError(400, `Invalid ${name}`); }
  if (raw.length !== bytes || (bytes === 65 && raw[0] !== 4)) throw new HttpError(400, `Invalid ${name}`);
  return value.replace(/=+$/, "");
}

export function cleanText(value: unknown, max: number, name: string, required = true): string {
  if (typeof value !== "string") throw new HttpError(400, `${name} must be text`);
  // strip control characters except newline
  const v = value.replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim();
  if (required && !v) throw new HttpError(400, `${name} is required`);
  if ([...v].length > max) throw new HttpError(400, `${name} must be at most ${max} characters`);
  return v;
}

/** Same-site path ("/x") or absolute https URL. */
export function cleanUrl(value: unknown, name: string, allowEmpty = false): string {
  const v = cleanText(value ?? "", 500, name, !allowEmpty);
  if (!v && allowEmpty) return "";
  if (v.startsWith("/") && !v.startsWith("//") && !v.includes("\\")) return v;
  try {
    const u = new URL(v);
    if (u.protocol === "https:") return u.toString();
  } catch { /* fallthrough */ }
  throw new HttpError(400, `${name} must be a path starting with "/" or an https:// URL`);
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Constant-time string comparison (hash first so lengths never leak). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?: (a: ArrayBuffer, b: ArrayBuffer) => boolean };
  if (typeof subtle.timingSafeEqual === "function") return subtle.timingSafeEqual(ha, hb);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
