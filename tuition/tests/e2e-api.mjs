// End-to-end API test against a running instance (local `wrangler dev` or deployed).
// Usage: node tests/e2e-api.mjs <baseUrl> <setupToken> [pushMockPort]
// Starts a mock push service (when a port is given) and decrypts what the Worker sends.
import http from 'node:http';
import { createECDH, randomBytes } from 'node:crypto';
import ece from 'http_ece';

const BASE = process.argv[2] || 'http://localhost:8787';
const TOKEN = process.argv[3] || 'local-setup-token';
const PUSH_PORT = Number(process.argv[4] || 0);
let cookie = '';
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ✓', msg); } else { fail++; console.log('  ✗', msg); } };

async function call(method, path, body, extraHeaders = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-requested-with': 'tuition-app' } : {}), ...(cookie ? { cookie } : {}), ...extraHeaders },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

// ---- mock push service ----
const ua = createECDH('prime256v1'); ua.generateKeys();
const authSecret = randomBytes(16);
const received = [];
let server;
if (PUSH_PORT) {
  server = http.createServer((req, res) => {
    const chunks = []; req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const plain = ece.decrypt(Buffer.concat(chunks), { version: 'aes128gcm', privateKey: ua, authSecret });
        received.push({ headers: req.headers, payload: JSON.parse(plain.toString('utf8')) });
        res.writeHead(201); res.end();
      } catch (e) { console.log('decrypt failed', e.message); res.writeHead(400); res.end(); }
    });
  }).listen(PUSH_PORT);
}

function baghdadNow(offsetMin = 0) {
  const d = new Date(Date.now() + 3 * 3600_000 + offsetMin * 60_000);
  return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
}

console.log('— auth');
ok((await call('GET', '/api/students')).status === 401, 'protected route without session → 401');
ok((await call('POST', '/api/auth/setup', { token: 'wrong', username: 'owner', name: 'x', password: '12345678' })).status === 403, 'setup with wrong token rejected');
let r = await call('POST', '/api/auth/setup', { token: TOKEN, username: 'owner_test', name: 'مدير الاختبار', password: 'Test-pass-123' });
ok(r.status === 200 && cookie.startsWith('tm_session='), 'setup with token creates owner + session');
ok((await call('POST', '/api/auth/setup', { token: TOKEN, username: 'x2', name: 'x', password: '12345678' })).status === 403, 'second setup refused');
const saved = cookie; cookie = '';
ok((await call('POST', '/api/auth/login', { username: 'owner_test', password: 'bad-password' })).status === 401, 'wrong password → 401');
ok((await call('POST', '/api/auth/login', { username: 'owner_test', password: 'Test-pass-123' })).status === 200, 'login works');
const r403 = await fetch(BASE + '/api/students', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' });
ok(r403.status === 403, 'mutation without CSRF header → 403');
const rOrigin = await call('POST', '/api/students', {}, { origin: 'https://evil.example' });
ok(rOrigin.status === 403, 'cross-origin mutation → 403');
cookie = saved;

console.log('— meta & settings');
const meta = (await call('GET', '/api/meta')).data;
ok(meta.subjects.length === 5 && meta.settings.timezone === 'Asia/Baghdad', 'default subjects + Baghdad timezone');
const [ar, en, math] = meta.subjects;
const grade = meta.grades[5];

if (PUSH_PORT) {
  r = await call('POST', '/api/push/subscribe', { endpoint: `http://127.0.0.1:${PUSH_PORT}/push/abc`, keys: { p256dh: ua.getPublicKey('base64url'), auth: authSecret.toString('base64url') } });
  ok(r.status === 400, 'non-https push endpoint rejected');
}

console.log('— students: example from brief (Ahmed)');
const sunday = (() => { const n = baghdadNow(); const d = new Date(n.date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7 || 7)); return d.toISOString().slice(0, 10); })();
r = await call('POST', '/api/students', { name: 'أحمد', phone: '07701234567', grade_id: grade.id, subject_ids: [ar.id, math.id],
  total_cost: 200000, discount: 20000, installments_count: 6, first_amount: 30000, first_due_date: sunday, pay_weekday: 0, due_time: '17:00', frequency: 'weekly' });
ok(r.status === 201, 'create student');
const ahmed = r.data.id;
let d = (await call('GET', `/api/students/${ahmed}`)).data;
ok(d.student.final_cost === 180000, 'final = 200,000 − 20,000 = 180,000');
ok(d.installments.length === 6 && d.installments.every((i) => i.amount === 30000), '6 installments × 30,000');
ok(d.installments.every((i) => new Date(i.due_date + 'T00:00:00Z').getUTCDay() === 0 && i.due_time === '17:00'), 'all on Sunday 17:00');
ok(new Date(d.installments[0].due_at).toISOString().slice(11, 16) === '14:00', '17:00 Baghdad stored as 14:00 UTC');
ok(d.student.subject_ids.length === 2, 'two subjects selected (not all)');

r = await call('POST', '/api/students', { name: 'خطأ', total_cost: 100, discount: 200, installments_count: 1, first_due_date: sunday });
ok(r.status === 400 && r.data.field === 'discount', 'discount > total rejected');

console.log('— payments');
r = await call('POST', `/api/students/${ahmed}/payments`, { amount: 45000, paid_on: baghdadNow().date, method: 'cash' });
ok(r.status === 201 && r.data.paid_total === 45000, 'record payment 45,000');
d = (await call('GET', `/api/students/${ahmed}`)).data;
ok(d.student.remaining === 135000, 'remaining 135,000');
ok(d.installments[0].is_paid === 1 && d.installments[1].paid_amount === 15000 && !d.installments[1].is_paid, 'inst1 paid, inst2 partial 15,000');
ok((await call('POST', `/api/students/${ahmed}/payments`, { amount: 999999 })).status === 400, 'overpayment rejected');
const payId = d.payments[0].id;
ok((await call('PUT', `/api/payments/${payId}`, { amount: 60000, paid_on: baghdadNow().date, method: 'transfer' })).status === 200, 'edit payment → 60,000');
d = (await call('GET', `/api/students/${ahmed}`)).data;
ok(d.installments[1].is_paid === 1 && d.student.paid_total === 60000, 're-allocated after edit');

console.log('— manual schedule edit');
r = await call('PUT', `/api/students/${ahmed}/schedule`, { schedule: [{ amount: 100000, due_date: sunday, due_time: '17:00' }, { amount: 70000, due_date: sunday, due_time: '18:00' }] });
ok(r.status === 400, 'schedule sum ≠ final rejected');
r = await call('PUT', `/api/students/${ahmed}/schedule`, { schedule: [
  { amount: 60000, due_date: sunday, due_time: '17:00' }, { amount: 70000, due_date: sunday, due_time: '18:30', note: 'مخصص' }, { amount: 50000, due_date: sunday, due_time: '19:00' }] });
ok(r.status === 200, 'custom 3-installment schedule saved');
d = (await call('GET', `/api/students/${ahmed}`)).data;
ok(d.installments.length === 3 && d.installments[0].is_paid === 1 && d.installments[1].paid_amount === 0, 'payments re-applied to new schedule');

console.log('— edit student');
r = await call('PUT', `/api/students/${ahmed}`, { ...d.student, name: 'أحمد علي', phone: '07800000000', subject_ids: [en.id], discount: 30000 });
ok(r.status === 200 && r.data.regenerated, 'edit with price change regenerates schedule');
d = (await call('GET', `/api/students/${ahmed}`)).data;
ok(d.student.name === 'أحمد علي' && d.student.final_cost === 170000 && d.installments.reduce((a, i) => a + i.amount, 0) === 170000, 'new final 170,000 and schedule sums');
ok((await call('PUT', `/api/students/${ahmed}`, { ...d.student, discount: 150000 })).status === 400, 'cannot reduce final below paid');

console.log('— completion');
r = await call('POST', `/api/students/${ahmed}/payments`, { amount: d.student.remaining });
ok(r.data.completed === true, 'paying remaining marks completed');
d = (await call('GET', `/api/students/${ahmed}`)).data;
ok(d.student.status === 'completed' && d.installments.every((i) => i.is_paid), 'status completed, all installments paid');
const types = d.notifications.map((n) => n.type);
ok(types.includes('payment') && types.includes('completed') && types.includes('new_student'), 'payment / completed / new student notifications logged');
await call('DELETE', `/api/payments/${d.payments[0].id}`);
d = (await call('GET', `/api/students/${ahmed}`)).data;
ok(d.student.status === 'active', 'deleting a payment reverts completed → active');

console.log('— reminders (cron)');
if (PUSH_PORT) {
  // Workers refuse plain-http push endpoints in the API; insert the mock directly via a second https-looking endpoint is not possible,
  // so this branch only runs when the caller pre-registers the mock (see run script).
}
const due = baghdadNow(-1), soon = baghdadNow(30), past = baghdadNow(-3 * 24 * 60);
r = await call('POST', '/api/students', { name: 'سارة', phone: '07711111111', subject_ids: [math.id], total_cost: 90000, discount: 0, installments_count: 3,
  first_amount: 30000, first_due_date: past.date, pay_weekday: 0, due_time: past.time, frequency: 'weekly' });
const sara = r.data.id;
await call('PUT', `/api/students/${sara}/schedule`, { schedule: [
  { amount: 30000, due_date: past.date, due_time: past.time }, { amount: 30000, due_date: due.date, due_time: due.time }, { amount: 30000, due_date: soon.date, due_time: soon.time }] });
r = await call('POST', '/api/cron/run');
ok(r.status === 200, 'cron run endpoint');
console.log('    summary', JSON.stringify(r.data.summary));
ok(r.data.summary.due === 1, 'due-now reminder sent once');
ok(r.data.summary.overdue >= 1, 'overdue reminder sent');
ok(r.data.summary.remind_hour === 1, 'one-hour-before reminder sent');
r = await call('POST', '/api/cron/run');
ok(!r.data.summary.due && !r.data.summary.overdue && !r.data.summary.remind_hour, 'second run sends nothing (idempotent)');
d = (await call('GET', `/api/students/${sara}`)).data;
const dueN = d.notifications.find((n) => n.type === 'due');
ok(dueN && dueN.title === 'تنبيه تسديد قسط الطالب سارة' && dueN.body.includes('المبلغ المطلوب: 30,000 دينار عراقي') && dueN.body.includes('القسط رقم 2 من 3') && dueN.body.includes('الحالة: غير مدفوع'), 'due notification text');
await call('POST', `/api/students/${sara}/status`, { action: 'stop' });
r = await call('GET', '/api/installments?view=overdue');
ok(!r.data.items.some((i) => i.student_id === sara), 'stopped student hidden from installment board');
await call('POST', `/api/students/${sara}/status`, { action: 'activate' });

console.log('— boards & dashboard');
for (const v of ['today', 'tomorrow', 'week', 'overdue', 'upcoming', 'paid']) {
  r = await call('GET', `/api/installments?view=${v}`); ok(r.status === 200 && Array.isArray(r.data.items), `installments view ${v} (${r.data.items.length})`);
}
ok((await call('GET', '/api/installments?view=overdue')).data.items.some((i) => i.student_id === sara), 'overdue view lists Sara');
r = await call('GET', '/api/dashboard');
ok(r.status === 200 && r.data.counts.total === 2 && r.data.overdue.n >= 1, 'dashboard counts');
r = await call('GET', '/api/students');
ok(r.data.students.length === 2 && r.data.students.find((s) => s.id === sara).overdue_count >= 1, 'list with overdue aggregates');

console.log('— reference data & settings');
ok((await call('POST', '/api/subjects', { name: 'الكيمياء', default_price: 50000 })).status === 201, 'add subject');
ok((await call('POST', '/api/subjects', { name: 'الكيمياء' })).status === 400, 'duplicate subject rejected');
ok((await call('DELETE', `/api/subjects/${math.id}`)).status === 400, 'cannot delete subject in use');
ok((await call('POST', '/api/grades', { name: 'الأول الابتدائي' })).status === 201, 'add grade');
r = await call('PUT', '/api/settings', { ...meta.settings, system_name: 'معهد الاختبار', remind_custom_minutes: 30 });
ok(r.status === 200 && r.data.settings.system_name === 'معهد الاختبار', 'update settings');
ok((await call('PUT', '/api/settings', { timezone: 'Mars/Base' })).status === 400, 'invalid timezone rejected');

console.log('— admins & password');
ok((await call('POST', '/api/admins', { username: 'helper', name: 'مساعد', password: 'helper-pass-1' })).status === 200, 'add second admin');
ok((await call('POST', '/api/auth/password', { current: 'wrong', password: 'New-pass-456' })).status === 400, 'password change needs current');
ok((await call('POST', '/api/auth/password', { current: 'Test-pass-123', password: 'New-pass-456' })).status === 200, 'password changed');

console.log('— backup / restore / archive / delete');
const backup = (await call('GET', '/api/backup')).data;
ok(backup.tables.students.length === 2 && backup.tables.payments.length >= 1, 'backup contains data');
ok((await call('DELETE', `/api/students/${sara}`, { confirm_name: 'سارة' })).status === 400, 'delete requires archive first');
await call('POST', `/api/students/${sara}/status`, { action: 'archive' });
ok((await call('GET', '/api/students')).data.students.length === 1, 'archived student hidden');
ok((await call('GET', '/api/students?archived=1')).data.students.length === 1, 'archived list');
ok((await call('DELETE', `/api/students/${sara}`, { confirm_name: 'خطأ' })).status === 400, 'wrong confirmation name rejected');
ok((await call('DELETE', `/api/students/${sara}`, { confirm_name: 'سارة' })).status === 200, 'permanent delete after archive');
r = await call('POST', '/api/restore', backup);
ok(r.status === 200, `restore backup (${r.data?.rows} rows)`);
r = await call('GET', '/api/students');
ok(r.data.students.length === 2, 'students restored');

console.log('— logout');
await call('POST', '/api/auth/logout');
ok((await call('GET', '/api/students')).status === 401, 'session invalid after logout');

console.log(`\n${pass} passed, ${fail} failed`);
server?.close();
process.exit(fail ? 1 : 0);
