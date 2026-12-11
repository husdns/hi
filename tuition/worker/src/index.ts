// Worker entry: API router, static assets and the Cron Trigger.
import { Admin, DEFAULT_SETTINGS, Env, HttpError, Settings, bad, getSettings, int, json, readJson, str, validateSettings } from './core';
import * as auth from './auth';
import * as st from './students';
import { dailyCleanup, notify, runReminders } from './notify';
import { addDays, localNow } from './time';
import { serveStatic } from './static';

type Ctx = { req: Request; env: Env; url: URL; admin: Admin; params: string[]; exec: ExecutionContext };
type Handler = (c: Ctx) => Promise<Response>;
const routes: [string, RegExp, Handler][] = [];
const route = (method: string, path: string, h: Handler) =>
  routes.push([method, new RegExp('^' + path.replace(/:(\w+)/g, '(\\d+)') + '$'), h]);

// ---------------- dashboard ----------------
route('GET', '/api/dashboard', async ({ env }) => {
  const s = await getSettings(env.DB);
  const now = localNow(s.timezone);
  const today = now.date, in7 = addDays(today, 6);
  const live = `st.archived_at IS NULL`;
  const [counts, money, todayDue, overdue, upcoming, recentStudents, recentPayments, monthly, nextDays, todayPaid] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS total, SUM(status='active') AS active, SUM(status='stopped') AS stopped, SUM(status='completed') AS completed
      FROM students st WHERE ${live}`),
    env.DB.prepare(`SELECT COALESCE(SUM(total_cost),0) AS total_cost, COALESCE(SUM(discount),0) AS discount, COALESCE(SUM(final_cost),0) AS final_cost,
      COALESCE(SUM(paid_total),0) AS paid FROM students st WHERE ${live}`),
    env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(i.amount - i.paid_amount),0) AS amount FROM installments i JOIN students st ON st.id = i.student_id
      WHERE ${live} AND st.status = 'active' AND i.is_paid = 0 AND i.due_date = ?`).bind(today),
    env.DB.prepare(`SELECT COUNT(*) AS n, COUNT(DISTINCT i.student_id) AS students, COALESCE(SUM(i.amount - i.paid_amount),0) AS amount
      FROM installments i JOIN students st ON st.id = i.student_id WHERE ${live} AND st.status = 'active' AND i.is_paid = 0 AND i.due_date < ?`).bind(today),
    env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(i.amount - i.paid_amount),0) AS amount FROM installments i JOIN students st ON st.id = i.student_id
      WHERE ${live} AND st.status = 'active' AND i.is_paid = 0 AND i.due_date > ? AND i.due_date <= ?`).bind(today, in7),
    env.DB.prepare(`SELECT st.id, st.name, st.final_cost, st.paid_total, st.status, st.created_at, g.name AS grade_name
      FROM students st LEFT JOIN grades g ON g.id = st.grade_id WHERE ${live} ORDER BY st.created_at DESC LIMIT 6`),
    env.DB.prepare(`SELECT p.id, p.amount, p.paid_on, p.method, p.created_at, st.id AS student_id, st.name AS student_name
      FROM payments p JOIN students st ON st.id = p.student_id ORDER BY p.created_at DESC LIMIT 8`),
    env.DB.prepare(`SELECT substr(paid_on, 1, 7) AS month, SUM(amount) AS amount, COUNT(*) AS n FROM payments
      WHERE paid_on >= ? GROUP BY month ORDER BY month`).bind(addDays(today, -200).slice(0, 7) + '-01'),
    env.DB.prepare(`SELECT i.due_date, SUM(i.amount - i.paid_amount) AS amount, COUNT(*) AS n FROM installments i JOIN students st ON st.id = i.student_id
      WHERE ${live} AND st.status = 'active' AND i.is_paid = 0 AND i.due_date >= ? AND i.due_date <= ? GROUP BY i.due_date`).bind(today, addDays(today, 13)),
    env.DB.prepare(`SELECT COALESCE(SUM(amount),0) AS amount, COUNT(*) AS n FROM payments WHERE paid_on = ?`).bind(today),
  ]);
  const m = (money.results[0] as any);
  return json({
    today, now: now.time, weekday: now.weekday,
    counts: counts.results[0], money: { ...m, remaining: Math.max(0, m.final_cost - m.paid) },
    todayDue: todayDue.results[0], overdue: overdue.results[0], upcoming: upcoming.results[0], todayPaid: todayPaid.results[0],
    recentStudents: recentStudents.results, recentPayments: recentPayments.results,
    monthly: monthly.results, nextDays: nextDays.results,
  });
});

// ---------------- students ----------------
route('GET', '/api/students', ({ env, url }) => st.listStudents(env, url));
route('POST', '/api/students', ({ req, env, admin }) => st.createStudent(req, env, admin));
route('GET', '/api/students/:id', ({ env, params }) => st.getStudent(env, +params[0]));
route('PUT', '/api/students/:id', ({ req, env, params }) => st.updateStudent(req, env, +params[0]));
route('DELETE', '/api/students/:id', ({ req, env, params }) => st.deleteStudent(req, env, +params[0]));
route('POST', '/api/students/:id/status', ({ req, env, params }) => st.setStatus(req, env, +params[0]));
route('PUT', '/api/students/:id/schedule', ({ req, env, params }) => st.replaceSchedule(req, env, +params[0]));
route('POST', '/api/students/:id/payments', ({ req, env, admin, params }) => st.addPayment(req, env, admin, +params[0]));
route('PUT', '/api/payments/:id', ({ req, env, params }) => st.updatePayment(req, env, +params[0]));
route('DELETE', '/api/payments/:id', ({ env, params }) => st.deletePayment(env, +params[0]));

// ---------------- installments board ----------------
route('GET', '/api/installments', async ({ env, url }) => {
  const s = await getSettings(env.DB);
  const today = localNow(s.timezone).date;
  const view = url.searchParams.get('view') || 'today';
  const base = `SELECT i.id, i.student_id, i.seq, i.amount, i.paid_amount, i.is_paid, i.paid_at, i.due_date, i.due_time, i.due_at, i.note,
      st.name AS student_name, st.phone, st.status AS student_status, g.name AS grade_name,
      (SELECT COUNT(*) FROM installments x WHERE x.student_id = i.student_id) AS total_count
    FROM installments i JOIN students st ON st.id = i.student_id LEFT JOIN grades g ON g.id = st.grade_id
    WHERE st.archived_at IS NULL AND st.status <> 'stopped'`;
  const q: Record<string, [string, unknown[]]> = {
    today: [`${base} AND i.due_date = ? ORDER BY i.is_paid, i.due_at`, [today]],
    tomorrow: [`${base} AND i.due_date = ? ORDER BY i.is_paid, i.due_at`, [addDays(today, 1)]],
    week: [`${base} AND i.due_date >= ? AND i.due_date <= ? ORDER BY i.due_at`, [today, addDays(today, 6)]],
    overdue: [`${base} AND i.is_paid = 0 AND i.due_date < ? ORDER BY i.due_at`, [today]],
    paid: [`${base} AND i.is_paid = 1 ORDER BY i.paid_at DESC, i.due_at DESC LIMIT 300`, []],
    upcoming: [`${base} AND i.is_paid = 0 AND i.due_date > ? ORDER BY i.due_at LIMIT 300`, [today]],
  };
  if (!q[view]) throw bad('عرض غير معروف');
  const [sql, binds] = q[view];
  const [{ results }, counts] = await Promise.all([
    env.DB.prepare(sql).bind(...binds).all(),
    env.DB.prepare(`SELECT
        SUM(i.due_date = ?1 AND i.is_paid = 0) AS today, SUM(i.due_date = ?2 AND i.is_paid = 0) AS tomorrow,
        SUM(i.due_date >= ?1 AND i.due_date <= ?3 AND i.is_paid = 0) AS week, SUM(i.due_date < ?1 AND i.is_paid = 0) AS overdue,
        SUM(i.due_date > ?1 AND i.is_paid = 0) AS upcoming, SUM(i.is_paid = 1) AS paid
      FROM installments i JOIN students st ON st.id = i.student_id WHERE st.archived_at IS NULL AND st.status <> 'stopped'`)
      .bind(today, addDays(today, 1), addDays(today, 6)).first(),
  ]);
  return json({ view, today, items: results, counts });
});

route('GET', '/api/payments', async ({ env, url }) => {
  const limit = Math.min(500, Number(url.searchParams.get('limit')) || 100);
  const { results } = await env.DB.prepare(`SELECT p.*, st.name AS student_name FROM payments p JOIN students st ON st.id = p.student_id
    ORDER BY p.paid_on DESC, p.id DESC LIMIT ?`).bind(limit).all();
  return json({ payments: results });
});

// ---------------- notifications ----------------
route('GET', '/api/notifications', async ({ env, url }) => {
  const type = url.searchParams.get('type');
  const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare(`SELECT * FROM notifications WHERE created_at < ? ${type ? 'AND type = ?' : ''}
    ORDER BY created_at DESC, id DESC LIMIT 60`).bind(...(type ? [before, type] : [before])).all();
  const unread = await env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL').first<{ n: number }>();
  return json({ notifications: results, unread: unread?.n ?? 0 });
});
route('GET', '/api/notifications/unread', async ({ env }) => {
  const unread = await env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL').first<{ n: number }>();
  return json({ unread: unread?.n ?? 0 });
});
route('POST', '/api/notifications/read', async ({ req, env }) => {
  const b = await readJson(req);
  if (b.id) await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND read_at IS NULL').bind(Date.now(), int(b.id, 'id', 'id', 1)).run();
  else await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE read_at IS NULL').bind(Date.now()).run();
  return json({ ok: true });
});
route('DELETE', '/api/notifications', async ({ env }) => {
  await env.DB.prepare('DELETE FROM notifications WHERE created_at < ?').bind(Date.now() - 90 * 86400_000).run();
  return json({ ok: true });
});

// ---------------- push subscriptions ----------------
route('GET', '/api/push/key', async ({ env }) => json({ publicKey: env.VAPID_PUBLIC_KEY || null }));
route('GET', '/api/push/status', async ({ env, admin }) => {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first<{ n: number }>();
  const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE admin_id = ?').bind(admin.id).first<{ n: number }>();
  return json({ devices: r?.n ?? 0, mine: mine?.n ?? 0 });
});
route('POST', '/api/push/subscribe', async ({ req, env, admin }) => {
  const b = await readJson(req);
  const endpoint = str(b.endpoint, 'endpoint', 'endpoint', 1000, true);
  if (!/^https:\/\//.test(endpoint)) throw bad('عنوان الاشتراك غير صالح');
  const p256dh = str(b.keys?.p256dh, 'p256dh', 'p256dh', 200, true);
  const authKey = str(b.keys?.auth, 'auth', 'auth', 100, true);
  await env.DB.prepare(`INSERT INTO push_subscriptions (admin_id, endpoint, p256dh, auth, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET admin_id = excluded.admin_id, p256dh = excluded.p256dh, auth = excluded.auth, fail_count = 0`)
    .bind(admin.id, endpoint, p256dh, authKey, (req.headers.get('user-agent') || '').slice(0, 200), Date.now()).run();
  return json({ ok: true });
});
route('POST', '/api/push/unsubscribe', async ({ req, env }) => {
  const b = await readJson(req);
  await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(String(b.endpoint || '')).run();
  return json({ ok: true });
});
route('POST', '/api/push/test', async ({ env, admin }) => {
  const r = await notify(env, { type: 'test', title: 'إشعار تجريبي ✅', body: `الإشعارات تعمل بنجاح على هذا الجهاز.\nأُرسل بواسطة: ${admin.name}`, url: '/notifications' });
  return json(r);
});
route('POST', '/api/cron/run', async ({ env }) => json(await runReminders(env)));

// ---------------- settings & reference data ----------------
route('GET', '/api/settings', async ({ env }) => json({ settings: await getSettings(env.DB) }));
route('PUT', '/api/settings', async ({ req, env }) => {
  const cur = await getSettings(env.DB);
  const next = validateSettings(await readJson(req), cur);
  await env.DB.batch(Object.entries(next).map(([k, v]) =>
    env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, JSON.stringify(v))));
  if (next.timezone !== cur.timezone) await st.recomputeAllDueTimes(env, next.timezone);
  return json({ settings: next });
});
route('GET', '/api/meta', async ({ env, admin }) => {
  const [settings, subjects, grades] = await Promise.all([
    getSettings(env.DB),
    env.DB.prepare('SELECT s.*, (SELECT COUNT(*) FROM student_subjects x WHERE x.subject_id = s.id) AS used FROM subjects s ORDER BY sort, id').all(),
    env.DB.prepare('SELECT g.*, (SELECT COUNT(*) FROM students x WHERE x.grade_id = g.id) AS used FROM grades g ORDER BY sort, id').all(),
  ]);
  return json({ settings, subjects: subjects.results, grades: grades.results, admin, vapidPublicKey: env.VAPID_PUBLIC_KEY || null });
});

for (const table of ['subjects', 'grades'] as const) {
  const label = table === 'subjects' ? 'المادة' : 'الصف';
  route('POST', `/api/${table}`, async ({ req, env }) => {
    const b = await readJson(req);
    const name = str(b.name, 'name', label, 60, true);
    const dup = await env.DB.prepare(`SELECT 1 FROM ${table} WHERE name = ?`).bind(name).first();
    if (dup) throw bad(`${label} موجود مسبقاً`, 'name');
    const max = await env.DB.prepare(`SELECT COALESCE(MAX(sort),0) AS m FROM ${table}`).first<{ m: number }>();
    const res = table === 'subjects'
      ? await env.DB.prepare('INSERT INTO subjects (name, default_price, sort) VALUES (?, ?, ?)').bind(name, int(b.default_price ?? 0, 'default_price', 'السعر', 0, 1e11), max!.m + 1).run()
      : await env.DB.prepare('INSERT INTO grades (name, sort) VALUES (?, ?)').bind(name, max!.m + 1).run();
    return json({ ok: true, id: res.meta.last_row_id }, 201);
  });
  route('PUT', `/api/${table}/:id`, async ({ req, env, params }) => {
    const b = await readJson(req);
    const name = str(b.name, 'name', label, 60, true);
    const dup = await env.DB.prepare(`SELECT 1 FROM ${table} WHERE name = ? AND id <> ?`).bind(name, +params[0]).first();
    if (dup) throw bad(`${label} موجود مسبقاً`, 'name');
    if (table === 'subjects') await env.DB.prepare('UPDATE subjects SET name = ?, default_price = ?, active = ?, sort = COALESCE(?, sort) WHERE id = ?')
      .bind(name, int(b.default_price ?? 0, 'default_price', 'السعر', 0, 1e11), b.active === false ? 0 : 1, b.sort ?? null, +params[0]).run();
    else await env.DB.prepare('UPDATE grades SET name = ?, active = ?, sort = COALESCE(?, sort) WHERE id = ?').bind(name, b.active === false ? 0 : 1, b.sort ?? null, +params[0]).run();
    return json({ ok: true });
  });
  route('DELETE', `/api/${table}/:id`, async ({ env, params }) => {
    const used = table === 'subjects'
      ? await env.DB.prepare('SELECT COUNT(*) AS n FROM student_subjects WHERE subject_id = ?').bind(+params[0]).first<{ n: number }>()
      : await env.DB.prepare('SELECT COUNT(*) AS n FROM students WHERE grade_id = ?').bind(+params[0]).first<{ n: number }>();
    if (used!.n > 0) throw bad(`لا يمكن حذف ${label} لأنه مرتبط بـ ${used!.n} طالب. يمكنك إخفاؤه بدلاً من ذلك`);
    await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(+params[0]).run();
    return json({ ok: true });
  });
}

// ---------------- admins & password ----------------
route('GET', '/api/admins', ({ env }) => auth.listAdmins(env));
route('POST', '/api/admins', ({ req, env, admin }) => auth.createAdmin(req, env, admin));
route('DELETE', '/api/admins/:id', ({ env, admin, params }) => auth.deleteAdmin(env, admin, +params[0]));
route('POST', '/api/auth/password', ({ req, env, admin }) => auth.handleChangePassword(req, env, admin));

// ---------------- backup / restore ----------------
const BACKUP_TABLES = ['settings', 'subjects', 'grades', 'students', 'student_subjects', 'installments', 'payments', 'notifications'] as const;
route('GET', '/api/backup', async ({ env }) => {
  const res = await env.DB.batch(BACKUP_TABLES.map((t) => env.DB.prepare(`SELECT * FROM ${t}`)));
  const tables: Record<string, unknown[]> = {};
  BACKUP_TABLES.forEach((t, i) => { tables[t] = res[i].results; });
  return json({ app: 'tuition-manager', version: 1, exported_at: new Date().toISOString(), tables });
});
route('POST', '/api/restore', async ({ req, env }) => {
  const b = await readJson(req, 25_000_000);
  if (b?.app !== 'tuition-manager' || !b.tables || typeof b.tables !== 'object') throw bad('ملف النسخة الاحتياطية غير صالح');
  const cols: Record<string, Set<string>> = {};
  for (const t of BACKUP_TABLES) {
    const { results } = await env.DB.prepare(`PRAGMA table_info(${t})`).all<{ name: string }>();
    cols[t] = new Set(results.map((r) => r.name));
  }
  const stmts: D1PreparedStatement[] = [env.DB.prepare('PRAGMA defer_foreign_keys = true')];
  for (const t of [...BACKUP_TABLES].reverse()) stmts.push(env.DB.prepare(`DELETE FROM ${t}`));
  let rows = 0;
  for (const t of BACKUP_TABLES) {
    const list = b.tables[t];
    if (!Array.isArray(list)) throw bad(`الجدول ${t} مفقود في ملف النسخة الاحتياطية`);
    for (const row of list) {
      const keys = Object.keys(row).filter((k) => cols[t].has(k));
      if (!keys.length) continue;
      stmts.push(env.DB.prepare(`INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).bind(...keys.map((k) => row[k] ?? null)));
      rows++;
    }
  }
  if (stmts.length > 20000) throw bad('النسخة الاحتياطية كبيرة جداً للاستعادة دفعة واحدة');
  await env.DB.batch(stmts); // one transaction: all or nothing
  const s = await getSettings(env.DB);
  await st.recomputeAllDueTimes(env, s.timezone);
  return json({ ok: true, rows });
});

// ---------------- dispatcher ----------------
const PUBLIC: Record<string, (req: Request, env: Env) => Promise<Response>> = {
  'GET /api/auth/state': auth.handleAuthState,
  'POST /api/auth/login': auth.handleLogin,
  'POST /api/auth/setup': auth.handleSetup,
  'POST /api/auth/logout': auth.handleLogout,
};

async function handleApi(req: Request, env: Env, url: URL, exec: ExecutionContext): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    // CSRF defence: custom header (forces a CORS preflight that we never grant) + Origin check.
    const origin = req.headers.get('origin');
    if (req.headers.get('x-requested-with') !== 'tuition-app' || (origin && origin !== url.origin))
      throw new HttpError(403, 'طلب غير مسموح');
  }
  const pub = PUBLIC[`${req.method} ${url.pathname}`];
  if (pub) return pub(req, env);
  const admin = await auth.currentAdmin(req, env);
  if (!admin) throw new HttpError(401, 'يجب تسجيل الدخول');
  for (const [m, re, h] of routes) {
    if (m !== req.method) continue;
    const match = url.pathname.match(re);
    if (match) return h({ req, env, url, admin, params: match.slice(1), exec });
  }
  throw new HttpError(404, 'المسار غير موجود');
}

export default {
  async fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(req, env, url, exec);
      } catch (e: any) {
        if (e instanceof HttpError) return json({ error: e.message, field: e.field }, e.status);
        console.error('API error', e?.stack || e);
        return json({ error: 'حدث خطأ غير متوقع في الخادم' }, 500);
      }
    }
    return serveStatic(req, url);
  },

  async scheduled(event: ScheduledController, env: Env, exec: ExecutionContext) {
    const r = await runReminders(env, event.scheduledTime);
    if (Object.keys(r.summary).length) console.log('reminders', JSON.stringify(r.summary));
    if (new Date(event.scheduledTime).getUTCMinutes() === 7 && new Date(event.scheduledTime).getUTCHours() === 0) exec.waitUntil(dailyCleanup(env));
  },
};

export { DEFAULT_SETTINGS };
export type { Settings };
