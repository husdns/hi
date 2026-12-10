import type { Settings, Installment } from './api';

export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
export const FREQ_LABEL = { weekly: 'أسبوعياً', biweekly: 'كل أسبوعين', monthly: 'شهرياً' } as const;
export const STATUS_LABEL = { active: 'نشط', stopped: 'متوقف', completed: 'مكتمل' } as const;
export const METHOD_LABEL: Record<string, string> = { cash: 'نقداً', transfer: 'تحويل', card: 'بطاقة', other: 'أخرى' };

export const nf = (n: number) => Math.round(n || 0).toLocaleString('en-US');
export function money(n: number, s?: Pick<Settings, 'currency_symbol'>) { return `${nf(n)} ${s?.currency_symbol ?? 'د.ع'}`; }

/** Converts Arabic-Indic / Persian digits and strips separators → integer string. */
export function toAsciiDigits(v: string) {
  return v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}
export function parseAmount(v: string): number {
  const s = toAsciiDigits(v).replace(/[^\d]/g, '');
  return s ? Math.min(Number(s), 1e11) : 0;
}

export function weekdayOf(date: string) { return new Date(date + 'T00:00:00Z').getUTCDay(); }
export function dateLong(date: string) {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  return `${WEEKDAYS[weekdayOf(date)]} ${d} ${MONTHS[m - 1]} ${y}`;
}
export function dateShort(date: string) {
  if (!date) return '';
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}
export function time12(t: string) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}
export function addDays(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}
export function relDay(date: string, today: string) {
  const d = daysBetween(today, date);
  if (d === 0) return 'اليوم';
  if (d === 1) return 'غداً';
  if (d === -1) return 'أمس';
  if (d === 2) return 'بعد يومين';
  if (d === -2) return 'قبل يومين';
  if (d > 2 && d <= 10) return `بعد ${d} أيام`;
  if (d < -2 && d >= -10) return `قبل ${-d} أيام`;
  return d > 0 ? `بعد ${d} يوماً` : `قبل ${-d} يوماً`;
}
export function ago(ms: number) {
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return 'الآن';
  const m = Math.floor(s / 60); if (m < 60) return m === 1 ? 'قبل دقيقة' : m === 2 ? 'قبل دقيقتين' : `قبل ${m} دقيقة`;
  const h = Math.floor(m / 60); if (h < 24) return h === 1 ? 'قبل ساعة' : h === 2 ? 'قبل ساعتين' : `قبل ${h} ساعات`;
  const d = Math.floor(h / 24); if (d < 30) return d === 1 ? 'أمس' : `قبل ${d} يوماً`;
  return new Date(ms).toLocaleDateString('ar-IQ-u-nu-latn');
}
export function dateTimeFromMs(ms: number) {
  return new Date(ms).toLocaleString('ar-IQ-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
}

export type InstState = 'paid' | 'partial' | 'today' | 'overdue' | 'upcoming';
export function instState(i: Pick<Installment, 'is_paid' | 'paid_amount' | 'due_date'>, today: string): InstState {
  if (i.is_paid) return 'paid';
  if (i.due_date < today) return 'overdue';
  if (i.due_date === today) return 'today';
  if (i.paid_amount > 0) return 'partial';
  return 'upcoming';
}
export const INST_LABEL: Record<InstState, string> = { paid: 'مدفوع', partial: 'مدفوع جزئياً', today: 'مستحق اليوم', overdue: 'متأخر', upcoming: 'قادم' };

/** Arabic-aware normalisation for search. */
export function norm(s: string) {
  return toAsciiDigits(s || '').toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ').trim();
}

/** Iraqi mobile → international for WhatsApp (07xx… → 9647xx…). */
export function waNumber(phone: string) {
  let d = toAsciiDigits(phone).replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '964' + d.slice(1);
  if (d.length === 10 && d.startsWith('7')) d = '964' + d;
  return d;
}
