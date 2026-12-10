// Shared types, HTTP helpers and settings.
import { isTime, isValidTimeZone } from './time';

export interface Env {
  DB: D1Database;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  SETUP_TOKEN?: string;
}

export interface Admin { id: number; username: string; name: string; role: 'owner' | 'admin' }

export class HttpError extends Error {
  constructor(public status: number, message: string, public field?: string) { super(message); }
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });
}

export const bad = (msg: string, field?: string) => new HttpError(400, msg, field);

export async function readJson<T = any>(req: Request, maxBytes = 1_000_000): Promise<T> {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > maxBytes) throw new HttpError(413, 'حجم البيانات كبير جداً');
  const text = await req.text();
  if (text.length > maxBytes * 2) throw new HttpError(413, 'حجم البيانات كبير جداً');
  if (!text) return {} as T;
  try { return JSON.parse(text); } catch { throw bad('صيغة البيانات غير صحيحة'); }
}

// ---------- validation helpers ----------
export function int(v: unknown, field: string, label: string, min = 0, max = 1e12): number {
  const n = typeof v === 'string' ? Number(v.replace(/[,\s٬]/g, '')) : Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw bad(`${label}: يجب أن يكون رقماً صحيحاً`, field);
  if (n < min) throw bad(`${label}: يجب ألا يقل عن ${min.toLocaleString('en-US')}`, field);
  if (n > max) throw bad(`${label}: يجب ألا يزيد عن ${max.toLocaleString('en-US')}`, field);
  return n;
}
export function str(v: unknown, field: string, label: string, max = 200, required = false): string {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  if (required && !s) throw bad(`${label}: هذا الحقل مطلوب`, field);
  if (s.length > max) throw bad(`${label}: النص أطول من المسموح (${max} حرف)`, field);
  return s;
}

// ---------- settings ----------
export const DEFAULT_SETTINGS = {
  system_name: 'إدارة الطلاب والأقساط',
  currency_name: 'دينار عراقي',
  currency_symbol: 'د.ع',
  timezone: 'Asia/Baghdad',
  default_due_time: '17:00',
  rounding: 250,
  notify_enabled: true,
  remind_day_before: true,
  remind_hour_before: true,
  remind_at_due: true,
  remind_overdue: true,
  overdue_after_hours: 24,
  overdue_repeat_daily: false,
  remind_custom_minutes: 0,
  notify_payment: true,
  notify_completed: true,
  notify_new_student: true,
};
export type Settings = typeof DEFAULT_SETTINGS;

export async function getSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const s: any = { ...DEFAULT_SETTINGS };
  for (const r of results) {
    if (r.key in s) { try { s[r.key] = JSON.parse(r.value); } catch { /* ignore corrupt */ } }
  }
  return s;
}

export function validateSettings(input: any, current: Settings): Settings {
  const out: any = { ...current };
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (!(k in input)) continue;
    const def = DEFAULT_SETTINGS[k];
    const v = input[k];
    if (typeof def === 'boolean') out[k] = !!v;
    else if (typeof def === 'number') {
      const lim: Record<string, [number, number]> = {
        rounding: [1, 100000], overdue_after_hours: [0, 24 * 30], remind_custom_minutes: [0, 60 * 24 * 7],
      };
      const [mn, mx] = lim[k] ?? [0, 1e9];
      out[k] = int(v, k, k, mn, mx);
    } else out[k] = str(v, k, k, 80, true);
  }
  if (!isValidTimeZone(out.timezone)) throw bad('المنطقة الزمنية غير صحيحة', 'timezone');
  if (!isTime(out.default_due_time)) throw bad('وقت التسديد الافتراضي غير صحيح', 'default_due_time');
  return out;
}

export function money(n: number, s: Settings): string {
  return `${Math.round(n).toLocaleString('en-US')} ${s.currency_name}`;
}
