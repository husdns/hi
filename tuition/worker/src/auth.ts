import { Admin, Env, HttpError, bad, json, readJson, str } from './core';
import { hashPassword, randomToken, sha256, timingSafeEqual, verifyPassword } from './crypto';

const COOKIE = 'tm_session';
const SESSION_DAYS = 30;
const DAY = 86400_000;

function cookieHeader(token: string, maxAgeSec: number) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
}

function readCookie(req: Request): string | null {
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=') || null;
  }
  return null;
}

export async function currentAdmin(req: Request, env: Env): Promise<Admin | null> {
  const token = readCookie(req);
  if (!token || token.length > 100) return null;
  const id = await sha256(token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT a.id, a.username, a.name, a.role, s.expires_at FROM sessions s JOIN admins a ON a.id = s.admin_id
     WHERE s.id = ? AND s.expires_at > ?`).bind(id, now).first<Admin & { expires_at: number }>();
  if (!row) return null;
  if (row.expires_at - now < (SESSION_DAYS - 1) * DAY) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').bind(now + SESSION_DAYS * DAY, id).run();
  }
  return { id: row.id, username: row.username, name: row.name, role: row.role };
}

async function createSession(env: Env, adminId: number, req: Request): Promise<string> {
  const token = randomToken(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (id, admin_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(token), adminId, now, now + SESSION_DAYS * DAY, (req.headers.get('user-agent') || '').slice(0, 200)),
    env.DB.prepare('UPDATE admins SET last_login_at = ? WHERE id = ?').bind(now, adminId),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
  ]);
  return token;
}

export function validatePassword(p: unknown): string {
  if (typeof p !== 'string' || p.length < 8) throw bad('كلمة المرور يجب أن تكون 8 أحرف على الأقل', 'password');
  if (p.length > 200) throw bad('كلمة المرور طويلة جداً', 'password');
  return p;
}
export function validateUsername(u: unknown): string {
  const s = str(u, 'username', 'اسم المستخدم', 40, true);
  if (!/^[A-Za-z0-9_.-]{3,40}$/.test(s)) throw bad('اسم المستخدم: أحرف إنجليزية وأرقام فقط (3 أحرف على الأقل)', 'username');
  return s;
}

export async function adminCount(env: Env): Promise<number> {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM admins').first<{ n: number }>();
  return r?.n ?? 0;
}

export async function handleAuthState(req: Request, env: Env) {
  const admin = await currentAdmin(req, env);
  const setupRequired = (await adminCount(env)) === 0;
  return json({ authenticated: !!admin, admin, setupRequired, setupAvailable: !!env.SETUP_TOKEN });
}

export async function handleSetup(req: Request, env: Env) {
  if ((await adminCount(env)) > 0) throw new HttpError(403, 'تم إعداد النظام مسبقاً');
  const body = await readJson(req);
  if (!env.SETUP_TOKEN) throw new HttpError(403, 'رمز الإعداد غير مُعد على الخادم');
  if (typeof body.token !== 'string' || !timingSafeEqual(body.token.trim(), env.SETUP_TOKEN)) {
    await recordFailure(req, env);
    throw new HttpError(403, 'رمز الإعداد غير صحيح', 'token');
  }
  await checkRate(req, env);
  const username = validateUsername(body.username);
  const name = str(body.name, 'name', 'الاسم', 80, true);
  const pw = await hashPassword(validatePassword(body.password));
  const res = await env.DB.prepare(
    `INSERT INTO admins (username, name, password_hash, password_salt, password_iter, role, created_at)
     SELECT ?, ?, ?, ?, ?, 'owner', ? WHERE NOT EXISTS (SELECT 1 FROM admins)`)
    .bind(username, name, pw.hash, pw.salt, pw.iterations, Date.now()).run();
  if (!res.meta.changes) throw new HttpError(403, 'تم إعداد النظام مسبقاً');
  const token = await createSession(env, res.meta.last_row_id as number, req);
  return json({ ok: true }, 200, { 'set-cookie': cookieHeader(token, SESSION_DAYS * 86400) });
}

function clientIp(req: Request) {
  return req.headers.get('cf-connecting-ip') || 'local';
}
async function checkRate(req: Request, env: Env) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at > ?')
    .bind(clientIp(req), Date.now() - 15 * 60_000).first<{ n: number }>();
  if ((r?.n ?? 0) >= 10) throw new HttpError(429, 'محاولات كثيرة خاطئة. حاول مجدداً بعد 15 دقيقة');
}
async function recordFailure(req: Request, env: Env) {
  await env.DB.prepare('INSERT INTO login_attempts (ip, at) VALUES (?, ?)').bind(clientIp(req), Date.now()).run();
}

export async function handleLogin(req: Request, env: Env) {
  await checkRate(req, env);
  const body = await readJson(req);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const row = await env.DB.prepare('SELECT * FROM admins WHERE username = ?').bind(username)
    .first<{ id: number; password_hash: string; password_salt: string; password_iter: number }>();
  // Always run PBKDF2 to keep timing uniform whether or not the user exists.
  const ok = row
    ? await verifyPassword(password, row.password_hash, row.password_salt, row.password_iter)
    : (await hashPassword(password, 'AAAAAAAAAAAAAAAAAAAAAA'), false);
  if (!row || !ok) {
    await recordFailure(req, env);
    throw new HttpError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
  }
  const token = await createSession(env, row.id, req);
  return json({ ok: true }, 200, { 'set-cookie': cookieHeader(token, SESSION_DAYS * 86400) });
}

export async function handleLogout(req: Request, env: Env) {
  const token = readCookie(req);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': cookieHeader('', 0) });
}

export async function handleChangePassword(req: Request, env: Env, admin: Admin) {
  const body = await readJson(req);
  const row = await env.DB.prepare('SELECT * FROM admins WHERE id = ?').bind(admin.id)
    .first<{ password_hash: string; password_salt: string; password_iter: number }>();
  if (!row || !(await verifyPassword(String(body.current ?? ''), row.password_hash, row.password_salt, row.password_iter)))
    throw bad('كلمة المرور الحالية غير صحيحة', 'current');
  const pw = await hashPassword(validatePassword(body.password));
  const token = randomToken(32);
  const now = Date.now();
  // Changing the password signs out every other session.
  await env.DB.batch([
    env.DB.prepare('UPDATE admins SET password_hash = ?, password_salt = ?, password_iter = ? WHERE id = ?')
      .bind(pw.hash, pw.salt, pw.iterations, admin.id),
    env.DB.prepare('DELETE FROM sessions WHERE admin_id = ?').bind(admin.id),
    env.DB.prepare('INSERT INTO sessions (id, admin_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(token), admin.id, now, now + SESSION_DAYS * DAY, (req.headers.get('user-agent') || '').slice(0, 200)),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': cookieHeader(token, SESSION_DAYS * 86400) });
}

// ---------- admin accounts ----------
export async function listAdmins(env: Env) {
  const { results } = await env.DB.prepare(
    'SELECT id, username, name, role, created_at, last_login_at FROM admins ORDER BY id').all();
  return json({ admins: results });
}
export async function createAdmin(req: Request, env: Env, admin: Admin) {
  if (admin.role !== 'owner') throw new HttpError(403, 'هذه العملية متاحة لمالك النظام فقط');
  const body = await readJson(req);
  const username = validateUsername(body.username);
  const name = str(body.name, 'name', 'الاسم', 80, true);
  const pw = await hashPassword(validatePassword(body.password));
  const exists = await env.DB.prepare('SELECT 1 FROM admins WHERE username = ?').bind(username).first();
  if (exists) throw bad('اسم المستخدم مستخدم مسبقاً', 'username');
  await env.DB.prepare(
    `INSERT INTO admins (username, name, password_hash, password_salt, password_iter, role, created_at) VALUES (?, ?, ?, ?, ?, 'admin', ?)`)
    .bind(username, name, pw.hash, pw.salt, pw.iterations, Date.now()).run();
  return json({ ok: true });
}
export async function deleteAdmin(env: Env, admin: Admin, id: number) {
  if (admin.role !== 'owner') throw new HttpError(403, 'هذه العملية متاحة لمالك النظام فقط');
  if (id === admin.id) throw bad('لا يمكنك حذف حسابك الحالي');
  await env.DB.prepare("DELETE FROM admins WHERE id = ? AND role <> 'owner'").bind(id).run();
  return json({ ok: true });
}
