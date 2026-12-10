// Notification creation, delivery (Web Push) and the scheduled reminder scan.
import { Env, Settings, getSettings, money } from './core';
import { sendPush } from './webpush';
import { WEEKDAYS_AR, time12Ar, weekdayOf } from './time';

export interface NewNotification {
  type: string;
  student_id?: number | null;
  installment_id?: number | null;
  student_name?: string | null;
  title: string;
  body: string;
  url?: string;
}

/** Stores the notification in the history and pushes it to every subscribed device. */
export async function notify(env: Env, n: NewNotification): Promise<{ id: number; delivered: number; failed: number }> {
  const now = Date.now();
  const ins = await env.DB.prepare(
    `INSERT INTO notifications (type, student_id, installment_id, student_name, title, body, url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(n.type, n.student_id ?? null, n.installment_id ?? null, n.student_name ?? null, n.title, n.body, n.url ?? '/', now).run();
  const id = ins.meta.last_row_id as number;
  const { delivered, failed } = await pushToAll(env, { id, type: n.type, title: n.title, body: n.body, url: n.url ?? '/', tag: `${n.type}-${n.installment_id ?? n.student_id ?? id}` });
  if (delivered || failed) {
    await env.DB.prepare('UPDATE notifications SET delivered = ?, failed = ? WHERE id = ?').bind(delivered, failed, id).run();
  }
  return { id, delivered, failed };
}

export async function pushToAll(env: Env, payload: Record<string, unknown>) {
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return { delivered: 0, failed: 0 };
  const { results: subs } = await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions')
    .all<{ id: number; endpoint: string; p256dh: string; auth: string }>();
  const cfg = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT };
  const results = await Promise.all(subs.map((s) => sendPush(s, payload, cfg)));
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [];
  let delivered = 0, failed = 0;
  results.forEach((r, i) => {
    const s = subs[i];
    if (r.ok) { delivered++; stmts.push(env.DB.prepare('UPDATE push_subscriptions SET last_success_at = ?, fail_count = 0 WHERE id = ?').bind(now, s.id)); }
    else {
      failed++;
      console.warn('push failed', r.status, r.error);
      if (r.gone) stmts.push(env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id));
      else stmts.push(env.DB.prepare('UPDATE push_subscriptions SET fail_count = fail_count + 1 WHERE id = ?').bind(s.id));
    }
  });
  if (stmts.length) await env.DB.batch(stmts);
  // Drop subscriptions that keep failing (e.g. revoked permission without 410).
  await env.DB.prepare('DELETE FROM push_subscriptions WHERE fail_count >= 20').run();
  return { delivered, failed };
}

export type ReminderKind = 'remind_custom' | 'remind_day' | 'remind_hour' | 'due' | 'overdue';

export interface DueRow {
  id: number; student_id: number; seq: number; amount: number; paid_amount: number;
  due_date: string; due_time: string; due_at: number; student_name: string; total_count: number;
  n_overdue: number | null; n_overdue_count: number;
}

function durationAr(minutes: number): string {
  if (minutes % 1440 === 0) { const d = minutes / 1440; return d === 1 ? 'يوم واحد' : d === 2 ? 'يومين' : `${d} أيام`; }
  if (minutes % 60 === 0) { const h = minutes / 60; return h === 1 ? 'ساعة واحدة' : h === 2 ? 'ساعتين' : `${h} ساعات`; }
  return `${minutes} دقيقة`;
}

export function installmentMessage(kind: ReminderKind, r: DueRow, s: Settings, now = Date.now()) {
  const remaining = r.amount - r.paid_amount;
  const when = `${WEEKDAYS_AR[weekdayOf(r.due_date)]} ${r.due_date} الساعة ${time12Ar(r.due_time)}`;
  const status = r.paid_amount > 0 ? `مدفوع جزئياً (${money(r.paid_amount, s)} من ${money(r.amount, s)})` : 'غير مدفوع';
  let title: string, lead: string;
  switch (kind) {
    case 'remind_custom':
      title = `تذكير مسبق: قسط الطالب ${r.student_name}`;
      lead = `موعد تسديد القسط بعد ${durationAr(s.remind_custom_minutes)}.`; break;
    case 'remind_day':
      title = `تذكير: قسط الطالب ${r.student_name} غداً`;
      lead = 'موعد تسديد القسط بعد يوم واحد.'; break;
    case 'remind_hour':
      title = `تذكير: قسط الطالب ${r.student_name} بعد ساعة`;
      lead = 'موعد تسديد القسط بعد ساعة واحدة.'; break;
    case 'due':
      title = `تنبيه تسديد قسط الطالب ${r.student_name}`;
      lead = 'موعد تسديد القسط قد حان.'; break;
    case 'overdue': {
      const lateMin = Math.max(1, Math.floor((now - r.due_at) / 60000));
      const lateTxt = lateMin >= 1440 ? durationAr(Math.floor(lateMin / 1440) * 1440) : lateMin >= 60 ? durationAr(Math.floor(lateMin / 60) * 60) : durationAr(lateMin);
      title = `تأخر تسديد قسط الطالب ${r.student_name}`;
      lead = `الطالب متأخر عن تسديد القسط منذ ${lateTxt}.`; break;
    }
  }
  const body = [
    lead,
    `المبلغ المطلوب: ${money(remaining, s)}`,
    `القسط رقم ${r.seq} من ${r.total_count}`,
    `الموعد: ${when}`,
    `الحالة: ${status}`,
  ].join('\n');
  return { title, body };
}

const HOUR = 3600_000, DAY = 86400_000;

/** Scans unpaid installments and sends every reminder whose time has come. Idempotent per installment/kind. */
export async function runReminders(env: Env, now = Date.now()) {
  const s = await getSettings(env.DB);
  const summary: Record<string, number> = {};
  if (!s.notify_enabled) return { skipped: true, summary };

  const base = `SELECT i.id, i.student_id, i.seq, i.amount, i.paid_amount, i.due_date, i.due_time, i.due_at,
      i.n_overdue, i.n_overdue_count, st.name AS student_name,
      (SELECT COUNT(*) FROM installments x WHERE x.student_id = i.student_id) AS total_count
    FROM installments i JOIN students st ON st.id = i.student_id
    WHERE i.is_paid = 0 AND st.archived_at IS NULL AND st.status = 'active' AND st.reminders_enabled = 1`;

  const plans: { kind: ReminderKind; col: string; sql: string; binds: unknown[] }[] = [];
  if (s.remind_custom_minutes > 0) {
    const m = s.remind_custom_minutes * 60000;
    plans.push({ kind: 'remind_custom', col: 'n_custom', sql: `${base} AND i.n_custom IS NULL AND i.due_at > ? AND i.due_at <= ?`, binds: [now, now + m] });
  }
  if (s.remind_day_before) {
    // Window: from 24h before until 2h before (so a fresh entry due in an hour does not get a "tomorrow" alert).
    plans.push({ kind: 'remind_day', col: 'n_day', sql: `${base} AND i.n_day IS NULL AND i.due_at > ? AND i.due_at <= ?`, binds: [now + 2 * HOUR, now + DAY] });
  }
  if (s.remind_hour_before) {
    plans.push({ kind: 'remind_hour', col: 'n_hour', sql: `${base} AND i.n_hour IS NULL AND i.due_at > ? AND i.due_at <= ?`, binds: [now, now + HOUR] });
  }
  if (s.remind_at_due) {
    plans.push({ kind: 'due', col: 'n_due', sql: `${base} AND i.n_due IS NULL AND i.due_at <= ? AND i.due_at > ?`, binds: [now, now - 12 * HOUR] });
  }
  if (s.remind_overdue) {
    const delay = Math.max(0, s.overdue_after_hours) * HOUR;
    const repeat = s.overdue_repeat_daily
      ? `(i.n_overdue IS NULL OR (i.n_overdue <= ? AND i.n_overdue_count < 30))`
      : `i.n_overdue IS NULL`;
    plans.push({
      kind: 'overdue', col: 'n_overdue',
      sql: `${base} AND i.due_at <= ? AND ${repeat}`,
      binds: s.overdue_repeat_daily ? [now - Math.max(delay, 60_000), now - DAY + 5 * 60_000] : [now - Math.max(delay, 60_000)],
    });
  }

  for (const p of plans) {
    const { results } = await env.DB.prepare(`${p.sql} ORDER BY i.due_at LIMIT 40`).bind(...p.binds).all<DueRow>();
    if (!results.length) continue;
    // Claim first (marker set) so overlapping runs cannot send the same reminder twice.
    const claimed: DueRow[] = [];
    for (const r of results) {
      const upd = p.kind === 'overdue'
        ? await env.DB.prepare(`UPDATE installments SET n_overdue = ?, n_overdue_count = n_overdue_count + 1
             WHERE id = ? AND is_paid = 0 AND n_overdue_count = ?`).bind(now, r.id, r.n_overdue_count).run()
        : await env.DB.prepare(`UPDATE installments SET ${p.col} = ? WHERE id = ? AND ${p.col} IS NULL AND is_paid = 0`).bind(now, r.id).run();
      if (upd.meta.changes) claimed.push(r);
    }
    for (const r of claimed) {
      const m = installmentMessage(p.kind, r, s, now);
      await notify(env, {
        type: p.kind, student_id: r.student_id, installment_id: r.id, student_name: r.student_name,
        title: m.title, body: m.body, url: `/students/${r.student_id}`,
      });
    }
    summary[p.kind] = claimed.length;
  }
  return { skipped: false, summary };
}

export async function dailyCleanup(env: Env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_attempts WHERE at < ?').bind(now - DAY),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
  ]);
}
