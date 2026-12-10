import type { Env } from "./env";
import { now } from "./util";

export type Settings = {
  title: string; body: string; icon: string; badge: string; image: string; url: string;
  enabled: string; total_sent: string; total_failed: string; last_run_at: string;
};

export async function getSettings(env: Env): Promise<Settings> {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const s: Record<string, string> = {};
  for (const r of results) s[r.key] = r.value;
  return s as Settings;
}

export async function setSettings(env: Env, values: Partial<Settings>) {
  const stmts = Object.entries(values).map(([k, v]) =>
    env.DB.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(k, String(v)),
  );
  if (stmts.length) await env.DB.batch(stmts);
}

export async function addLog(
  env: Env,
  entry: { level: "info" | "warn" | "error"; kind: string; message: string; sent?: number; failed?: number; removed?: number; details?: unknown },
) {
  await env.DB.prepare(
    "INSERT INTO logs (created_at, level, kind, message, sent, failed, removed, details) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
  ).bind(now(), entry.level, entry.kind, entry.message.slice(0, 500), entry.sent ?? 0, entry.failed ?? 0, entry.removed ?? 0,
    entry.details === undefined ? null : JSON.stringify(entry.details).slice(0, 4000)).run();
}

export async function counts(env: Env) {
  const r = await env.DB.prepare(
    "SELECT COUNT(*) AS total, COALESCE(SUM(active), 0) AS active FROM subscriptions",
  ).first<{ total: number; active: number }>();
  return { total: r?.total ?? 0, active: r?.active ?? 0, paused: (r?.total ?? 0) - (r?.active ?? 0) };
}
