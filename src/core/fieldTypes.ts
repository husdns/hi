/**
 * Typed field values: normalisation + validation for every FieldType.
 * Nothing here invents data: a value that does not fit its type is reported
 * as invalid and left for the user, never "fixed" by guessing.
 */
import { cleanName, isPlausibleArabicName, normalizeForMatch, toWesternDigits } from './arabic';
import type { FieldDef, FieldType } from './schema';

export interface Checked {
  /** normalised value to store ('' when nothing usable) */
  value: string;
  ok: boolean;
  /** soft warning (value kept, but user should look) */
  warn?: string;
  /** hard problem (value not usable as-is) */
  reason?: string;
}

const MONTHS: Record<string, number> = {
  'كانون الثاني': 1, 'شباط': 2, 'اذار': 3, 'نيسان': 4, 'ايار': 5, 'حزيران': 6, 'تموز': 7, 'اب': 8, 'ايلول': 9,
  'تشرين الاول': 10, 'تشرين الثاني': 11, 'كانون الاول': 12,
  'يناير': 1, 'فبراير': 2, 'مارس': 3, 'ابريل': 4, 'مايو': 5, 'يونيو': 6, 'يوليو': 7, 'اغسطس': 8, 'سبتمبر': 9, 'اكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12,
};

export const fieldType = (f: Pick<FieldDef, 'type'> | undefined): FieldType => f?.type ?? 'name';

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Accepts 12/3/2015, 12-03-2015, 2015/3/12, "12 3 2015", "12 آذار 2015". Returns ISO yyyy-mm-dd. */
export function parseDate(raw: string): Checked {
  let s = normalizeForMatch(toWesternDigits(raw).replace(/[/\\.\-]/g, ' '));
  for (const [name, n] of Object.entries(MONTHS).sort((a, b) => b[0].length - a[0].length)) {
    s = s.replace(new RegExp(`(^|\\s)${name}(?=\\s|$)`), `$1${n}`);
  }
  const nums = s.split(/\s+/).filter((x) => /^\d+$/.test(x)).map(Number);
  const leftovers = s.split(/\s+/).filter((x) => x && !/^\d+$/.test(x) && !['سنه', 'عام', 'يوم', 'شهر', 'في', 'من'].includes(x));
  if (nums.length !== 3 || leftovers.length) return { value: '', ok: false, reason: 'التاريخ غير مكتمل أو غير واضح (يوم/شهر/سنة)' };
  let [a, b, c] = nums;
  let y: number, m: number, d: number;
  if (a > 999) { y = a; m = b; d = c; } else { d = a; m = b; y = c; }
  if (y < 100) return { value: '', ok: false, reason: 'السنة يجب أن تكون بأربعة أرقام' };
  if (!validDate(y, m, d)) return { value: '', ok: false, reason: 'تاريخ غير صالح' };
  return { value: `${y}-${pad(m)}-${pad(d)}`, ok: true };
}

/** Formats a stored ISO date for export. */
export function formatDate(iso: string, fmt: DateFormat): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d] = m;
  if (fmt === 'dd/mm/yyyy') return `${d}/${mo}/${y}`;
  if (fmt === 'mm/dd/yyyy') return `${mo}/${d}/${y}`;
  if (fmt === 'yyyy/mm/dd') return `${y}/${mo}/${d}`;
  return iso;
}
export type DateFormat = 'yyyy-mm-dd' | 'dd/mm/yyyy' | 'mm/dd/yyyy' | 'yyyy/mm/dd';

function digitsOnly(raw: string) {
  return toWesternDigits(raw).replace(/[\s\-_.]/g, '');
}

export function checkValue(def: FieldDef | undefined, raw: string): Checked {
  const t = fieldType(def);
  const r = raw.trim();
  if (!r) return { value: '', ok: false, reason: 'فارغ' };
  switch (t) {
    case 'name': {
      const v = cleanName(r);
      if (!/\p{L}/u.test(r)) return { value: '', ok: false, reason: 'القيمة ليست اسماً عربياً واضحاً' };
      if (v.replace(/\s/g, '').length < 2) return { value: '', ok: false, reason: 'حرف واحد فقط — ليس اسماً' };
      if (!isPlausibleArabicName(v)) return { value: '', ok: false, reason: v.split(' ').length > 4 ? 'كلام كثير بعد اسم الحقل، أعد نطق الاسم فقط' : 'القيمة ليست اسماً عربياً واضحاً' };
      return { value: v, ok: true };
    }
    case 'date':
      return parseDate(r);
    case 'year': {
      const d = digitsOnly(r);
      if (!/^\d{4}$/.test(d) || +d < 1940 || +d > 2100) return { value: '', ok: false, reason: 'السنة يجب أن تكون 4 أرقام' };
      return { value: d, ok: true };
    }
    case 'id': {
      const d = digitsOnly(r);
      if (!/^\d+$/.test(d)) return { value: '', ok: false, reason: 'يجب أن يحتوي أرقاماً فقط' };
      // lengths are not enforced: EMIS rules are not known here. Only very short values are flagged.
      return { value: d, ok: true, warn: d.length < 4 ? 'الرقم قصير جداً — تحقق منه' : undefined };
    }
    case 'code': {
      const v = toWesternDigits(r).replace(/\s+/g, '').toUpperCase();
      if (!/^[\p{L}\p{N}/-]+$/u.test(v)) return { value: '', ok: false, reason: 'رمز غير صالح' };
      return { value: v, ok: true };
    }
    case 'phone': {
      let d = toWesternDigits(r).replace(/[\s\-()]/g, '');
      if (!/^\+?\d+$/.test(d)) return { value: '', ok: false, reason: 'رقم هاتف غير صالح' };
      if (d.startsWith('00964')) d = '+964' + d.slice(5);
      const local = d.startsWith('+964') ? '0' + d.slice(4) : d;
      return { value: d, ok: true, warn: /^07\d{9}$/.test(local) ? undefined : 'ليس بصيغة رقم موبايل عراقي (07xxxxxxxxx) — تحقق منه' };
    }
    case 'email': {
      const v = r.replace(/\s+/g, '').toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v)) return { value: '', ok: false, reason: 'بريد إلكتروني غير صالح' };
      return { value: v, ok: true };
    }
    case 'enum': {
      const n = normalizeForMatch(r);
      const opts = def?.options ?? [];
      const direct = opts.find((o) => normalizeForMatch(o) === n);
      if (direct) return { value: direct, ok: true };
      const syn = Object.entries(def?.synonyms ?? {}).find(([k]) => normalizeForMatch(k) === n);
      if (syn) return { value: syn[1], ok: true };
      return { value: '', ok: false, reason: `القيم المقبولة: ${opts.join('، ')}` };
    }
    case 'text':
    default: {
      const v = r.replace(/\s+/g, ' ');
      if (v.length > 120) return { value: '', ok: false, reason: 'النص طويل جداً' };
      return { value: v, ok: true };
    }
  }
}

/** Keyboard hint for inputs. */
export function inputModeFor(t: FieldType): 'text' | 'numeric' | 'tel' | 'email' {
  if (t === 'id' || t === 'year') return 'numeric';
  if (t === 'phone') return 'tel';
  if (t === 'email') return 'email';
  return 'text';
}

/** Whether a value typed by the user is fine for its type (for live hints; nothing is blocked while typing). */
export function liveIssue(def: FieldDef, value: string): string | undefined {
  if (!value.trim()) return undefined;
  const c = checkValue(def, value);
  if (!c.ok) return c.reason;
  if (c.warn) return c.warn;
  if (fieldType(def) === 'date' && c.value !== value.trim()) return undefined;
  return undefined;
}
