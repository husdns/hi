// Students, schedules and payments.
import { Admin, Env, HttpError, Settings, bad, getSettings, int, json, money, readJson, str } from './core';
import { Frequency, PlannedInstallment, allocatePayments, generateSchedule } from './schedule';
import { isDate, isTime, localNow, localToUtc, addDays } from './time';
import { notify } from './notify';

const STATUSES = ['active', 'stopped', 'completed'] as const;
const FREQS: Frequency[] = ['weekly', 'biweekly', 'monthly'];
const METHODS = ['cash', 'transfer', 'card', 'other'];

export interface StudentInput {
  name: string; phone: string; grade_id: number | null; subject_ids: number[];
  total_cost: number; discount: number; final_cost: number; installments_count: number;
  first_amount: number; first_due_date: string; pay_weekday: number; due_time: string;
  frequency: Frequency; notes: string; status: typeof STATUSES[number]; reminders_enabled: number;
}

export function parseStudent(b: any, s: Settings): StudentInput {
  const name = str(b.name, 'name', 'اسم الطالب', 100, true);
  if (name.length < 2) throw bad('اسم الطالب قصير جداً', 'name');
  const phone = str(b.phone, 'phone', 'رقم الهاتف', 30).replace(/[^\d+\s-]/g, '');
  const grade_id = b.grade_id == null || b.grade_id === '' ? null : int(b.grade_id, 'grade_id', 'الصف', 1);
  const subject_ids = Array.isArray(b.subject_ids) ? [...new Set(b.subject_ids.map((x: unknown) => int(x, 'subject_ids', 'المادة', 1)))] as number[] : [];
  const total_cost = int(b.total_cost, 'total_cost', 'التكلفة الكلية', 0, 1e11);
  const discount = int(b.discount ?? 0, 'discount', 'التخفيض', 0, 1e11);
  if (discount > total_cost) throw bad('التخفيض لا يمكن أن يتجاوز التكلفة الكلية', 'discount');
  const final_cost = total_cost - discount;
  const installments_count = int(b.installments_count ?? 1, 'installments_count', 'عدد الأقساط', 1, 200);
  const first_amount = int(b.first_amount ?? 0, 'first_amount', 'القسط الأول', 0, 1e11);
  if (first_amount > final_cost) throw bad('القسط الأول لا يمكن أن يتجاوز التكلفة النهائية', 'first_amount');
  if (installments_count === 1 && first_amount && first_amount !== final_cost)
    throw bad('عند وجود قسط واحد فقط يجب أن يساوي المبلغ النهائي', 'first_amount');
  if (!isDate(b.first_due_date)) throw bad('تاريخ الدفعة الأولى غير صحيح', 'first_due_date');
  const pay_weekday = int(b.pay_weekday ?? 0, 'pay_weekday', 'يوم التسديد', 0, 6);
  const due_time = b.due_time ? String(b.due_time) : s.default_due_time;
  if (!isTime(due_time)) throw bad('وقت التسديد غير صحيح', 'due_time');
  const frequency = (FREQS as string[]).includes(b.frequency) ? b.frequency as Frequency : 'weekly';
  const notes = str(b.notes, 'notes', 'الملاحظات', 2000);
  const status = (STATUSES as readonly string[]).includes(b.status) ? b.status : 'active';
  const reminders_enabled = b.reminders_enabled === false || b.reminders_enabled === 0 ? 0 : 1;
  return { name, phone, grade_id, subject_ids, total_cost, discount, final_cost, installments_count, first_amount,
    first_due_date: b.first_due_date, pay_weekday, due_time, frequency, notes, status, reminders_enabled };
}

export function parseSchedule(list: unknown, finalCost: number): PlannedInstallment[] {
  if (!Array.isArray(list) || list.length === 0) throw bad('جدول الأقساط فارغ');
  if (list.length > 200) throw bad('عدد الأقساط كبير جداً');
  const out = list.map((x: any, i) => {
    const amount = int(x?.amount, `schedule.${i}.amount`, `مبلغ القسط ${i + 1}`, 0, 1e11);
    if (!isDate(x?.due_date)) throw bad(`تاريخ القسط ${i + 1} غير صحيح`, `schedule.${i}.due_date`);
    if (!isTime(x?.due_time)) throw bad(`وقت القسط ${i + 1} غير صحيح`, `schedule.${i}.due_time`);
    return { seq: i + 1, amount, due_date: x.due_date as string, due_time: x.due_time as string, note: str(x?.note, 'note', 'ملاحظة القسط', 200) };
  });
  const sum = out.reduce((a, b) => a + b.amount, 0);
  if (sum !== finalCost) throw bad(`مجموع الأقساط (${sum.toLocaleString('en-US')}) يجب أن يساوي المبلغ النهائي (${finalCost.toLocaleString('en-US')})`, 'schedule');
  return out;
}

async function validateRefs(env: Env, inp: StudentInput) {
  if (inp.grade_id != null) {
    const g = await env.DB.prepare('SELECT 1 FROM grades WHERE id = ?').bind(inp.grade_id).first();
    if (!g) throw bad('الصف الدراسي غير موجود', 'grade_id');
  }
  if (inp.subject_ids.length) {
    const { results } = await env.DB.prepare(`SELECT id FROM subjects WHERE id IN (${inp.subject_ids.map(() => '?').join(',')})`).bind(...inp.subject_ids).all();
    if (results.length !== inp.subject_ids.length) throw bad('إحدى المواد المحددة غير موجودة', 'subject_ids');
  }
}

/** Writes a schedule while keeping row ids (and sent-reminder markers when the due time is unchanged). */
export async function writeSchedule(env: Env, studentId: number, plan: (PlannedInstallment & { note?: string })[], tz: string) {
  const { results: old } = await env.DB.prepare('SELECT id, due_at FROM installments WHERE student_id = ? ORDER BY seq, id').bind(studentId).all<{ id: number; due_at: number }>();
  const stmts: D1PreparedStatement[] = [];
  plan.forEach((p, i) => {
    const dueAt = localToUtc(p.due_date, p.due_time, tz);
    const prev = old[i];
    if (prev) {
      const reset = prev.due_at !== dueAt
        ? ', n_custom = NULL, n_day = NULL, n_hour = NULL, n_due = NULL, n_overdue = NULL, n_overdue_count = 0' : '';
      stmts.push(env.DB.prepare(`UPDATE installments SET seq = ?, amount = ?, due_date = ?, due_time = ?, due_at = ?, note = ?${reset} WHERE id = ?`)
        .bind(p.seq, p.amount, p.due_date, p.due_time, dueAt, p.note ?? '', prev.id));
    } else {
      stmts.push(env.DB.prepare('INSERT INTO installments (student_id, seq, amount, due_date, due_time, due_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(studentId, p.seq, p.amount, p.due_date, p.due_time, dueAt, p.note ?? ''));
    }
  });
  for (const o of old.slice(plan.length)) stmts.push(env.DB.prepare('DELETE FROM installments WHERE id = ?').bind(o.id));
  if (stmts.length) await env.DB.batch(stmts);
}

/** Re-applies all payments to the schedule and updates totals / automatic completion. */
export async function recompute(env: Env, studentId: number) {
  const st = await env.DB.prepare('SELECT final_cost, status, paid_total FROM students WHERE id = ?').bind(studentId)
    .first<{ final_cost: number; status: string; paid_total: number }>();
  if (!st) return { completedNow: false, paidTotal: 0 };
  const [{ results: inst }, { results: pays }] = await Promise.all([
    env.DB.prepare('SELECT id, seq, amount, due_date, paid_amount, is_paid, paid_at FROM installments WHERE student_id = ?').bind(studentId)
      .all<{ id: number; seq: number; amount: number; due_date: string; paid_amount: number; is_paid: number; paid_at: string | null }>(),
    env.DB.prepare('SELECT id, amount, paid_on FROM payments WHERE student_id = ?').bind(studentId).all<{ id: number; amount: number; paid_on: string }>(),
  ]);
  const alloc = allocatePayments(inst, pays);
  const byId = new Map(inst.map((i) => [i.id, i]));
  const stmts: D1PreparedStatement[] = [];
  for (const a of alloc) {
    const o = byId.get(a.id)!;
    if (o.paid_amount !== a.paid_amount || o.is_paid !== a.is_paid || o.paid_at !== a.paid_at)
      stmts.push(env.DB.prepare('UPDATE installments SET paid_amount = ?, is_paid = ?, paid_at = ? WHERE id = ?').bind(a.paid_amount, a.is_paid, a.paid_at, a.id));
  }
  const paidTotal = pays.reduce((n, p) => n + p.amount, 0);
  const fully = st.final_cost > 0 ? paidTotal >= st.final_cost : alloc.every((a) => a.is_paid);
  let status = st.status;
  if (fully && st.status === 'active') status = 'completed';
  if (!fully && st.status === 'completed') status = 'active';
  stmts.push(env.DB.prepare('UPDATE students SET paid_total = ?, status = ? WHERE id = ?').bind(paidTotal, status, studentId));
  await env.DB.batch(stmts);
  return { completedNow: status === 'completed' && st.status !== 'completed' && st.final_cost > 0, paidTotal };
}

// ---------- read models ----------
const STUDENT_SELECT = `SELECT s.*, g.name AS grade_name,
  (SELECT GROUP_CONCAT(ss.subject_id) FROM student_subjects ss WHERE ss.student_id = s.id) AS subject_csv
  FROM students s LEFT JOIN grades g ON g.id = s.grade_id`;

function shapeStudent(r: any) {
  const { subject_csv, ...rest } = r;
  return {
    ...rest,
    subject_ids: subject_csv ? String(subject_csv).split(',').map(Number) : [],
    remaining: Math.max(0, r.final_cost - r.paid_total),
  };
}

export async function listStudents(env: Env, url: URL) {
  const s = await getSettings(env.DB);
  const today = localNow(s.timezone).date;
  const archived = url.searchParams.get('archived') === '1';
  const [{ results: rows }, { results: agg }, { results: next }] = await Promise.all([
    env.DB.prepare(`${STUDENT_SELECT} WHERE s.archived_at IS ${archived ? 'NOT ' : ''}NULL ORDER BY s.name COLLATE NOCASE`).all(),
    env.DB.prepare(`SELECT student_id,
        SUM(CASE WHEN due_date < ?1 THEN amount - paid_amount ELSE 0 END) AS overdue_amount,
        SUM(CASE WHEN due_date < ?1 THEN 1 ELSE 0 END) AS overdue_count,
        SUM(CASE WHEN due_date = ?1 THEN 1 ELSE 0 END) AS due_today
      FROM installments WHERE is_paid = 0 GROUP BY student_id`).bind(today).all<any>(),
    env.DB.prepare(`SELECT * FROM (SELECT student_id, seq, amount - paid_amount AS amount, due_date, due_time, due_at,
        ROW_NUMBER() OVER (PARTITION BY student_id ORDER BY due_at, seq) AS rn FROM installments WHERE is_paid = 0) WHERE rn = 1`).all<any>(),
  ]);
  const aggMap = new Map(agg.map((a) => [a.student_id, a]));
  const nextMap = new Map(next.map((n) => [n.student_id, n]));
  const students = rows.map((r: any) => {
    const a = aggMap.get(r.id);
    const n = nextMap.get(r.id);
    return {
      ...shapeStudent(r),
      overdue_amount: a?.overdue_amount ?? 0, overdue_count: a?.overdue_count ?? 0, due_today: (a?.due_today ?? 0) > 0,
      next: n ? { seq: n.seq, amount: n.amount, due_date: n.due_date, due_time: n.due_time } : null,
    };
  });
  return json({ students, today });
}

export async function getStudent(env: Env, id: number) {
  const s = await getSettings(env.DB);
  const today = localNow(s.timezone).date;
  const row = await env.DB.prepare(`${STUDENT_SELECT} WHERE s.id = ?`).bind(id).first();
  if (!row) throw new HttpError(404, 'الطالب غير موجود');
  const [{ results: installments }, { results: payments }, { results: notifications }] = await Promise.all([
    env.DB.prepare('SELECT id, seq, amount, due_date, due_time, due_at, note, paid_amount, is_paid, paid_at FROM installments WHERE student_id = ? ORDER BY seq').bind(id).all(),
    env.DB.prepare(`SELECT p.*, a.name AS created_by_name FROM payments p LEFT JOIN admins a ON a.id = p.created_by
      WHERE p.student_id = ? ORDER BY p.paid_on DESC, p.id DESC`).bind(id).all(),
    env.DB.prepare('SELECT * FROM notifications WHERE student_id = ? ORDER BY created_at DESC LIMIT 100').bind(id).all(),
  ]);
  return json({ student: shapeStudent(row), installments, payments, notifications, today });
}

// ---------- mutations ----------
export async function createStudent(req: Request, env: Env, admin: Admin) {
  const body = await readJson(req);
  const s = await getSettings(env.DB);
  const inp = parseStudent(body, s);
  await validateRefs(env, inp);
  const plan = body.schedule ? parseSchedule(body.schedule, inp.final_cost) : generateSchedule({
    finalCost: inp.final_cost, count: inp.installments_count, firstAmount: inp.first_amount, firstDueDate: inp.first_due_date,
    weekday: inp.pay_weekday, dueTime: inp.due_time, frequency: inp.frequency, rounding: s.rounding,
  });
  if (body.schedule) { inp.installments_count = plan.length; inp.first_amount = plan[0].amount; inp.first_due_date = plan[0].due_date; }
  let initial: { amount: number; paid_on: string; method: string; note: string } | null = null;
  if (body.initial_payment && Number(body.initial_payment.amount) > 0) initial = parsePayment(body.initial_payment, inp.final_cost, s);

  const now = Date.now();
  const res = await env.DB.prepare(`INSERT INTO students (name, phone, grade_id, total_cost, discount, final_cost, installments_count,
      first_amount, first_due_date, pay_weekday, due_time, frequency, notes, status, reminders_enabled, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(inp.name, inp.phone, inp.grade_id, inp.total_cost, inp.discount, inp.final_cost, inp.installments_count, inp.first_amount,
      inp.first_due_date, inp.pay_weekday, inp.due_time, inp.frequency, inp.notes, inp.status === 'completed' ? 'active' : inp.status,
      inp.reminders_enabled, now, now).run();
  const id = res.meta.last_row_id as number;
  const stmts = inp.subject_ids.map((sid) => env.DB.prepare('INSERT INTO student_subjects (student_id, subject_id) VALUES (?, ?)').bind(id, sid));
  if (initial) stmts.push(env.DB.prepare('INSERT INTO payments (student_id, amount, paid_on, method, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, initial.amount, initial.paid_on, initial.method, initial.note || 'دفعة عند التسجيل', admin.id, now));
  if (stmts.length) await env.DB.batch(stmts);
  await writeSchedule(env, id, plan, s.timezone);
  await recompute(env, id);

  if (s.notify_new_student) {
    await notify(env, {
      type: 'new_student', student_id: id, student_name: inp.name,
      title: `تمت إضافة طالب جديد: ${inp.name}`,
      body: [`المبلغ النهائي: ${money(inp.final_cost, s)}`, `عدد الأقساط: ${plan.length}`,
        `أول دفعة: ${money(plan[0].amount, s)} بتاريخ ${plan[0].due_date}`].join('\n'),
      url: `/students/${id}`,
    });
  }
  return json({ id }, 201);
}

export async function updateStudent(req: Request, env: Env, id: number) {
  const body = await readJson(req);
  const s = await getSettings(env.DB);
  const cur = await env.DB.prepare('SELECT * FROM students WHERE id = ?').bind(id).first<any>();
  if (!cur) throw new HttpError(404, 'الطالب غير موجود');
  const inp = parseStudent(body, s);
  await validateRefs(env, inp);

  const sumRow = await env.DB.prepare('SELECT COALESCE(SUM(amount), 0) AS sum, COUNT(*) AS n FROM installments WHERE student_id = ?').bind(id).first<{ sum: number; n: number }>();
  const planChanged = ['installments_count', 'first_amount', 'first_due_date', 'pay_weekday', 'due_time', 'frequency', 'final_cost']
    .some((k) => (inp as any)[k] !== cur[k]);
  const regenerate = !!body.regenerate_schedule || planChanged || sumRow!.sum !== inp.final_cost;

  const paid = (await env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE student_id = ?').bind(id).first<{ n: number }>())!.n;
  if (paid > inp.final_cost) throw bad(`المبلغ النهائي لا يمكن أن يقل عن المبلغ المدفوع فعلاً (${money(paid, s)})`, 'discount');

  let status = inp.status;
  await env.DB.batch([
    env.DB.prepare(`UPDATE students SET name = ?, phone = ?, grade_id = ?, total_cost = ?, discount = ?, final_cost = ?, installments_count = ?,
        first_amount = ?, first_due_date = ?, pay_weekday = ?, due_time = ?, frequency = ?, notes = ?, status = ?, reminders_enabled = ?, updated_at = ?
        WHERE id = ?`)
      .bind(inp.name, inp.phone, inp.grade_id, inp.total_cost, inp.discount, inp.final_cost, inp.installments_count, inp.first_amount,
        inp.first_due_date, inp.pay_weekday, inp.due_time, inp.frequency, inp.notes, status, inp.reminders_enabled, Date.now(), id),
    env.DB.prepare('DELETE FROM student_subjects WHERE student_id = ?').bind(id),
    ...inp.subject_ids.map((sid) => env.DB.prepare('INSERT INTO student_subjects (student_id, subject_id) VALUES (?, ?)').bind(id, sid)),
  ]);
  if (regenerate) {
    await writeSchedule(env, id, generateSchedule({
      finalCost: inp.final_cost, count: inp.installments_count, firstAmount: inp.first_amount, firstDueDate: inp.first_due_date,
      weekday: inp.pay_weekday, dueTime: inp.due_time, frequency: inp.frequency, rounding: s.rounding,
    }), s.timezone);
  }
  const r = await recompute(env, id);
  if (r.completedNow && s.notify_completed) await notifyCompleted(env, id, inp.name, inp.final_cost, s);
  return json({ ok: true, regenerated: regenerate });
}

export async function replaceSchedule(req: Request, env: Env, id: number) {
  const body = await readJson(req);
  const s = await getSettings(env.DB);
  const cur = await env.DB.prepare('SELECT final_cost FROM students WHERE id = ?').bind(id).first<{ final_cost: number }>();
  if (!cur) throw new HttpError(404, 'الطالب غير موجود');
  const plan = parseSchedule(body.schedule, cur.final_cost);
  await writeSchedule(env, id, plan, s.timezone);
  await env.DB.prepare('UPDATE students SET installments_count = ?, first_amount = ?, first_due_date = ?, updated_at = ? WHERE id = ?')
    .bind(plan.length, plan[0].amount, plan[0].due_date, Date.now(), id).run();
  await recompute(env, id);
  return json({ ok: true });
}

export async function setStatus(req: Request, env: Env, id: number) {
  const body = await readJson(req);
  const action = String(body.action || '');
  const now = Date.now();
  const st = await env.DB.prepare('SELECT id, name, status, archived_at FROM students WHERE id = ?').bind(id).first<any>();
  if (!st) throw new HttpError(404, 'الطالب غير موجود');
  if (action === 'stop') await env.DB.prepare("UPDATE students SET status = 'stopped', updated_at = ? WHERE id = ?").bind(now, id).run();
  else if (action === 'activate') {
    await env.DB.prepare("UPDATE students SET status = 'active', updated_at = ? WHERE id = ?").bind(now, id).run();
    await recompute(env, id);
  } else if (action === 'archive') await env.DB.prepare('UPDATE students SET archived_at = ?, updated_at = ? WHERE id = ?').bind(now, now, id).run();
  else if (action === 'unarchive') await env.DB.prepare('UPDATE students SET archived_at = NULL, updated_at = ? WHERE id = ?').bind(now, id).run();
  else throw bad('إجراء غير معروف');
  return json({ ok: true });
}

export async function deleteStudent(req: Request, env: Env, id: number) {
  const body = await readJson(req);
  const st = await env.DB.prepare('SELECT name, archived_at FROM students WHERE id = ?').bind(id).first<{ name: string; archived_at: number | null }>();
  if (!st) throw new HttpError(404, 'الطالب غير موجود');
  if (!st.archived_at) throw bad('يجب أرشفة الطالب أولاً قبل الحذف النهائي');
  if (String(body.confirm_name ?? '').trim() !== st.name.trim()) throw bad('اكتب اسم الطالب بالضبط لتأكيد الحذف النهائي', 'confirm_name');
  await env.DB.batch([
    env.DB.prepare('UPDATE notifications SET student_id = NULL, installment_id = NULL WHERE student_id = ?').bind(id),
    env.DB.prepare('DELETE FROM payments WHERE student_id = ?').bind(id),
    env.DB.prepare('DELETE FROM installments WHERE student_id = ?').bind(id),
    env.DB.prepare('DELETE FROM student_subjects WHERE student_id = ?').bind(id),
    env.DB.prepare('DELETE FROM students WHERE id = ?').bind(id),
  ]);
  return json({ ok: true });
}

// ---------- payments ----------
function parsePayment(b: any, maxAmount: number, s: Settings) {
  const amount = int(b.amount, 'amount', 'مبلغ الدفعة', 1, 1e11);
  if (amount > maxAmount) throw bad(`مبلغ الدفعة أكبر من المبلغ المتبقي (${money(maxAmount, s)})`, 'amount');
  const paid_on = b.paid_on ? String(b.paid_on) : localNow(s.timezone).date;
  if (!isDate(paid_on)) throw bad('تاريخ الدفع غير صحيح', 'paid_on');
  if (paid_on > addDays(localNow(s.timezone).date, 1)) throw bad('تاريخ الدفع لا يمكن أن يكون في المستقبل', 'paid_on');
  const method = METHODS.includes(b.method) ? b.method : 'cash';
  const note = str(b.note, 'note', 'الملاحظة', 300);
  return { amount, paid_on, method, note };
}

async function notifyCompleted(env: Env, id: number, name: string, final: number, s: Settings) {
  await notify(env, {
    type: 'completed', student_id: id, student_name: name,
    title: `اكتملت أقساط الطالب ${name} 🎉`,
    body: `تم تسديد كامل المبلغ المطلوب: ${money(final, s)}\nالحالة: مكتمل`, url: `/students/${id}`,
  });
}

async function afterPaymentChange(env: Env, id: number, s: Settings, paidAmount: number | null) {
  const st = await env.DB.prepare('SELECT name, final_cost FROM students WHERE id = ?').bind(id).first<{ name: string; final_cost: number }>();
  const r = await recompute(env, id);
  if (paidAmount != null && s.notify_payment) {
    const remaining = Math.max(0, st!.final_cost - r.paidTotal);
    await notify(env, {
      type: 'payment', student_id: id, student_name: st!.name,
      title: `تم تسجيل دفعة للطالب ${st!.name}`,
      body: [`المبلغ المستلم: ${money(paidAmount, s)}`, `إجمالي المدفوع: ${money(r.paidTotal, s)}`, `المتبقي: ${money(remaining, s)}`].join('\n'),
      url: `/students/${id}`,
    });
  }
  if (r.completedNow && s.notify_completed) await notifyCompleted(env, id, st!.name, st!.final_cost, s);
  return r;
}

export async function addPayment(req: Request, env: Env, admin: Admin, id: number) {
  const body = await readJson(req);
  const s = await getSettings(env.DB);
  const st = await env.DB.prepare('SELECT final_cost, paid_total FROM students WHERE id = ?').bind(id).first<{ final_cost: number; paid_total: number }>();
  if (!st) throw new HttpError(404, 'الطالب غير موجود');
  const p = parsePayment(body, st.final_cost - st.paid_total, s);
  const res = await env.DB.prepare('INSERT INTO payments (student_id, amount, paid_on, method, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, p.amount, p.paid_on, p.method, p.note, admin.id, Date.now()).run();
  const r = await afterPaymentChange(env, id, s, p.amount);
  return json({ id: res.meta.last_row_id, paid_total: r.paidTotal, completed: r.completedNow }, 201);
}

export async function updatePayment(req: Request, env: Env, pid: number) {
  const body = await readJson(req);
  const s = await getSettings(env.DB);
  const pay = await env.DB.prepare('SELECT p.*, s.final_cost, s.paid_total FROM payments p JOIN students s ON s.id = p.student_id WHERE p.id = ?').bind(pid).first<any>();
  if (!pay) throw new HttpError(404, 'الدفعة غير موجودة');
  const p = parsePayment(body, pay.final_cost - pay.paid_total + pay.amount, s);
  await env.DB.prepare('UPDATE payments SET amount = ?, paid_on = ?, method = ?, note = ? WHERE id = ?').bind(p.amount, p.paid_on, p.method, p.note, pid).run();
  await afterPaymentChange(env, pay.student_id, s, null);
  return json({ ok: true });
}

export async function deletePayment(env: Env, pid: number) {
  const s = await getSettings(env.DB);
  const pay = await env.DB.prepare('SELECT student_id FROM payments WHERE id = ?').bind(pid).first<{ student_id: number }>();
  if (!pay) throw new HttpError(404, 'الدفعة غير موجودة');
  await env.DB.prepare('DELETE FROM payments WHERE id = ?').bind(pid).run();
  await afterPaymentChange(env, pay.student_id, s, null);
  return json({ ok: true });
}

export async function recomputeAllDueTimes(env: Env, tz: string) {
  const { results } = await env.DB.prepare('SELECT id, due_date, due_time FROM installments').all<{ id: number; due_date: string; due_time: string }>();
  const stmts = results.map((r) => env.DB.prepare('UPDATE installments SET due_at = ? WHERE id = ?').bind(localToUtc(r.due_date, r.due_time, tz), r.id));
  for (let i = 0; i < stmts.length; i += 200) await env.DB.batch(stmts.slice(i, i + 200));
}
