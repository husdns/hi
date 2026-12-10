// Time-zone helpers. All schedule math is done on local calendar dates
// (YYYY-MM-DD) in the configured zone (default Asia/Baghdad) and converted to
// UTC epoch milliseconds only for comparisons with "now".

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(tz: string): Intl.DateTimeFormat {
  let f = dtfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
    });
    dtfCache.set(tz, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

function parts(utcMs: number, tz: string) {
  const p: Record<string, string> = {};
  for (const x of dtf(tz).formatToParts(new Date(utcMs))) p[x.type] = x.value;
  return p;
}

/** Offset of `tz` from UTC at the given instant, in minutes (Baghdad = +180). */
export function tzOffsetMinutes(tz: string, utcMs: number): number {
  const p = parts(utcMs, tz);
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour === 24 ? 0 : +p.hour, +p.minute, +p.second);
  return Math.round((asUTC - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/** Local wall-clock date + time in `tz` → UTC epoch ms. */
export function localToUtc(date: string, time: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off1 = tzOffsetMinutes(tz, guess - 0);
  let utc = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(tz, utc);
  if (off2 !== off1) utc = guess - off2 * 60000;
  return utc;
}

export interface LocalNow { date: string; time: string; weekday: number; ms: number }

/** Current local calendar date/time in `tz`. */
export function localNow(tz: string, utcMs = Date.now()): LocalNow {
  const p = parts(utcMs, tz);
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, weekday: weekdayOf(date), ms: utcMs };
}

export function isDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export function isTime(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Adds calendar months, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(total / 12), nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ny, nm, Math.min(d, last))).toISOString().slice(0, 10);
}

export function weekdayOf(date: string): number {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}

export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function time12Ar(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const suffix = h < 12 ? 'ص' : 'م';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}
