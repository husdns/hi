import { describe, expect, it } from 'vitest';
import { allocatePayments, generateSchedule, splitAmount, scheduleDates } from '../worker/src/schedule';
import { addMonths, localNow, localToUtc, weekdayOf, time12Ar } from '../worker/src/time';
import { encryptPayload, vapidJwt } from '../worker/src/webpush';
import { installmentMessage } from '../worker/src/notify';
import { DEFAULT_SETTINGS } from '../worker/src/core';
import { hashPassword, verifyPassword } from '../worker/src/crypto';
// @ts-ignore
import ece from 'http_ece';
import { createECDH, createPublicKey, verify as nodeVerify, randomBytes } from 'node:crypto';

describe('schedule', () => {
  it('example from the brief: 200,000 − 20,000, first 30,000', () => {
    const plan = generateSchedule({ finalCost: 180000, count: 6, firstAmount: 30000, firstDueDate: '2026-12-13', weekday: 0, dueTime: '17:00', frequency: 'weekly' });
    expect(plan.map((p) => p.amount)).toEqual([30000, 30000, 30000, 30000, 30000, 30000]);
    expect(plan.reduce((a, b) => a + b.amount, 0)).toBe(180000);
    expect(plan.map((p) => p.due_date)).toEqual(['2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10', '2027-01-17']);
    expect(plan.every((p) => weekdayOf(p.due_date) === 0)).toBe(true);
  });
  it('uneven split keeps the exact total', () => {
    for (const [total, n] of [[100000, 3], [175000, 4], [1001, 3], [999999, 7]]) {
      const parts = splitAmount(total, n);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
      expect(parts.every((p) => p >= 0)).toBe(true);
    }
    const plan = generateSchedule({ finalCost: 155000, count: 4, firstAmount: 50000, firstDueDate: '2026-12-10', weekday: 0, dueTime: '17:00', frequency: 'weekly' });
    expect(plan.reduce((a, b) => a + b.amount, 0)).toBe(155000);
    expect(plan[0].due_date).toBe('2026-12-10'); // Thursday
    expect(plan[1].due_date).toBe('2026-12-13'); // following Sunday
  });
  it('biweekly and monthly', () => {
    expect(scheduleDates('2026-12-13', 3, 0, 'biweekly')).toEqual(['2026-12-13', '2026-12-27', '2027-01-10']);
    expect(scheduleDates('2027-01-31', 3, 0, 'monthly')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
  });
  it('single installment equals final cost', () => {
    expect(generateSchedule({ finalCost: 90000, count: 1, firstAmount: 0, firstDueDate: '2026-12-13', weekday: 0, dueTime: '17:00', frequency: 'weekly' }).map((p) => p.amount)).toEqual([90000]);
  });
});

describe('allocation', () => {
  const inst = [
    { id: 1, seq: 1, amount: 30000, due_date: '2026-12-13' },
    { id: 2, seq: 2, amount: 30000, due_date: '2026-12-20' },
    { id: 3, seq: 3, amount: 30000, due_date: '2026-12-27' },
  ];
  it('applies payments in order and marks partial', () => {
    const a = allocatePayments(inst, [{ id: 1, amount: 20000, paid_on: '2026-12-13' }, { id: 2, amount: 25000, paid_on: '2026-12-15' }]);
    expect(a.map((x) => x.paid_amount)).toEqual([30000, 15000, 0]);
    expect(a.map((x) => x.is_paid)).toEqual([1, 0, 0]);
    expect(a[0].paid_at).toBe('2026-12-15');
  });
  it('full payment marks all paid', () => {
    const a = allocatePayments(inst, [{ id: 1, amount: 90000, paid_on: '2026-12-01' }]);
    expect(a.every((x) => x.is_paid === 1 && x.paid_at === '2026-12-01')).toBe(true);
  });
});

describe('time zone (Asia/Baghdad = UTC+3)', () => {
  it('converts local due time to UTC', () => {
    expect(new Date(localToUtc('2026-12-13', '17:00', 'Asia/Baghdad')).toISOString()).toBe('2026-12-13T14:00:00.000Z');
    const n = localNow('Asia/Baghdad', Date.parse('2026-12-12T22:30:00Z'));
    expect(n.date).toBe('2026-12-13');
    expect(n.time).toBe('01:30');
    expect(n.weekday).toBe(0);
    expect(time12Ar('17:00')).toBe('5:00 م');
  });
});

describe('notification text', () => {
  it('contains name, amount, number, date and status', () => {
    const m = installmentMessage('due', { id: 1, student_id: 1, seq: 2, amount: 30000, paid_amount: 0, due_date: '2026-12-13', due_time: '17:00',
      due_at: 0, student_name: 'أحمد', total_count: 6, n_overdue: null, n_overdue_count: 0 }, DEFAULT_SETTINGS);
    expect(m.title).toBe('تنبيه تسديد قسط الطالب أحمد');
    expect(m.body).toContain('موعد تسديد القسط قد حان.');
    expect(m.body).toContain('المبلغ المطلوب: 30,000 دينار عراقي');
    expect(m.body).toContain('القسط رقم 2 من 6');
    expect(m.body).toContain('الأحد 2026-12-13 الساعة 5:00 م');
    expect(m.body).toContain('الحالة: غير مدفوع');
  });
});

describe('crypto', () => {
  it('password hash verifies', async () => {
    const h = await hashPassword('s3cret-pass', undefined, 1000);
    expect(await verifyPassword('s3cret-pass', h.hash, h.salt, 1000)).toBe(true);
    expect(await verifyPassword('wrong', h.hash, h.salt, 1000)).toBe(false);
  });

  it('web push payload decrypts with a browser-side implementation (RFC 8291)', async () => {
    const ua = createECDH('prime256v1'); ua.generateKeys();
    const authSecret = randomBytes(16);
    const msg = JSON.stringify({ title: 'تنبيه تسديد قسط الطالب أحمد', body: 'المبلغ المطلوب: 30,000 دينار عراقي' });
    const body = await encryptPayload(new TextEncoder().encode(msg), ua.getPublicKey().toString('base64url'), authSecret.toString('base64url'));
    const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret });
    expect(plain.toString('utf8')).toBe(msg);
  });

  it('VAPID JWT is a valid ES256 signature', async () => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = Buffer.from(await crypto.subtle.exportKey('raw', kp.publicKey)).toString('base64url');
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const jwt = await vapidJwt('https://fcm.googleapis.com', { publicKey: pub, privateKey: jwk.d!, subject: 'https://example.com' });
    const [h, c, sig] = jwt.split('.');
    expect(JSON.parse(Buffer.from(c, 'base64url').toString()).aud).toBe('https://fcm.googleapis.com');
    const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' });
    expect(nodeVerify('sha256', Buffer.from(`${h}.${c}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))).toBe(true);
  });
});
