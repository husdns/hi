import type { Env } from "./env";
import { addLog, getSettings, setSettings, type Settings } from "./db";
import { PushSender, type SendResult } from "./webpush";
import { now } from "./util";

type SubRow = { id: number; endpoint: string; p256dh: string; auth: string; failure_count: number };

const CONCURRENCY = 25;
const MAX_FAILURES = 5; // consecutive non-recoverable failures before a subscription is dropped

export function buildPayload(s: Settings, extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    title: s.title,
    body: s.body,
    icon: s.icon,
    badge: s.badge,
    image: s.image || undefined,
    url: s.url || "/",
    tag: "nogod",
    ts: Date.now(),
    ...extra,
  });
}

export async function createSender(env: Env): Promise<PushSender> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) throw new Error("VAPID keys are not configured (wrangler secret put VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY)");
  const subject = env.VAPID_SUBJECT || env.SITE_URL;
  if (!subject || !/^(mailto:|https:\/\/)/.test(subject)) throw new Error("VAPID_SUBJECT must be a mailto: or https:// URL");
  return PushSender.create({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject });
}

export interface RunSummary { attempted: number; sent: number; failed: number; removed: number; durationMs: number; errors: Record<string, number> }

/**
 * Sends the configured notification to the given subscriptions, removes dead ones,
 * updates counters and writes a log entry.
 */
export async function deliver(env: Env, subs: SubRow[], payload: string, kind: "cron" | "test", label: string): Promise<RunSummary> {
  const started = Date.now();
  const sender = await createSender(env);
  const t = now();
  const okIds: number[] = [];
  const goneIds: number[] = [];
  const failed: { id: number; drop: boolean }[] = [];
  const errors: Record<string, number> = {};
  const samples: string[] = [];

  for (let i = 0; i < subs.length; i += CONCURRENCY) {
    const chunk = subs.slice(i, i + CONCURRENCY);
    const results: SendResult[] = await Promise.all(
      chunk.map((s) => sender.send(s, payload, { ttl: kind === "cron" ? 600 : 3600, urgency: "high", topic: "nogod" })),
    );
    results.forEach((r, j) => {
      const sub = chunk[j];
      if (r.ok) return okIds.push(sub.id);
      const key = r.status ? `HTTP ${r.status}` : "network";
      errors[key] = (errors[key] ?? 0) + 1;
      if (samples.length < 5) samples.push(`#${sub.id} ${key}: ${r.error ?? ""}`.slice(0, 300));
      if (r.gone) goneIds.push(sub.id);
      // 400/403/413 = malformed / key mismatch: retry a few times then drop. 429/5xx/network = transient.
      else failed.push({ id: sub.id, drop: [400, 403, 413].includes(r.status) && sub.failure_count + 1 >= MAX_FAILURES });
    });
  }

  const stmts: D1PreparedStatement[] = [];
  for (const ids of chunked(okIds, 90)) {
    stmts.push(env.DB.prepare(`UPDATE subscriptions SET last_attempt_at=?, last_success_at=?, failure_count=0, sent_count=sent_count+1 WHERE id IN (${ids.map(() => "?").join(",")})`).bind(t, t, ...ids));
  }
  const dropIds = [...goneIds, ...failed.filter((f) => f.drop).map((f) => f.id)];
  for (const ids of chunked(dropIds, 90)) {
    stmts.push(env.DB.prepare(`DELETE FROM subscriptions WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids));
  }
  for (const ids of chunked(failed.filter((f) => !f.drop).map((f) => f.id), 90)) {
    stmts.push(env.DB.prepare(`UPDATE subscriptions SET last_attempt_at=?, failure_count=failure_count+1 WHERE id IN (${ids.map(() => "?").join(",")})`).bind(t, ...ids));
  }
  stmts.push(env.DB.prepare("UPDATE settings SET value = CAST(CAST(value AS INTEGER) + CAST(? AS INTEGER) AS TEXT) WHERE key = 'total_sent'").bind(okIds.length));
  stmts.push(env.DB.prepare("UPDATE settings SET value = CAST(CAST(value AS INTEGER) + CAST(? AS INTEGER) AS TEXT) WHERE key = 'total_failed'").bind(subs.length - okIds.length));
  await env.DB.batch(stmts);

  const summary: RunSummary = { attempted: subs.length, sent: okIds.length, failed: subs.length - okIds.length, removed: dropIds.length, durationMs: Date.now() - started, errors };
  await addLog(env, {
    level: summary.failed === 0 ? "info" : summary.sent === 0 ? "error" : "warn",
    kind,
    message: `${label}: ${summary.sent}/${summary.attempted} delivered${summary.removed ? `, ${summary.removed} expired removed` : ""}`,
    sent: summary.sent, failed: summary.failed, removed: summary.removed,
    details: { durationMs: summary.durationMs, errors, samples },
  });
  return summary;
}

function* chunked<T>(arr: T[], size: number) {
  for (let i = 0; i < arr.length; i += size) yield arr.slice(i, i + size);
}

/** The Cron Trigger body (every 10 minutes). */
export async function runScheduled(env: Env, cron: string): Promise<RunSummary | null> {
  const settings = await getSettings(env);
  // housekeeping, cheap
  await env.DB.batch([
    env.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(now() - 86400),
    env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?").bind(now()),
    env.DB.prepare("DELETE FROM logs WHERE id NOT IN (SELECT id FROM logs ORDER BY id DESC LIMIT 2000)"),
  ]);
  if (settings.enabled !== "1") return null;

  const limit = Math.max(1, Math.min(10000, Number(env.MAX_PUSH_PER_RUN) || 500));
  // Least-recently-attempted first, so if there are more subscribers than one run can handle, everyone rotates fairly.
  const { results } = await env.DB.prepare(
    "SELECT id, endpoint, p256dh, auth, failure_count FROM subscriptions WHERE active = 1 ORDER BY last_attempt_at ASC, id ASC LIMIT ?",
  ).bind(limit).all<SubRow>();

  await setSettings(env, { last_run_at: String(now()) });
  if (!results.length) return { attempted: 0, sent: 0, failed: 0, removed: 0, durationMs: 0, errors: {} };
  try {
    return await deliver(env, results, buildPayload(settings), "cron", `Scheduled run (${cron})`);
  } catch (e) {
    await addLog(env, { level: "error", kind: "cron", message: `Scheduled run failed: ${e instanceof Error ? e.message : String(e)}` });
    throw e;
  }
}
