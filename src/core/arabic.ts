/** Arabic text helpers used by voice, OCR, Excel and duplicate detection. */

const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;

/** Normalisation for matching only (never for stored values). */
export function normalizeForMatch(s: string): string {
  return s
    .replace(DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ی/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Light clean-up for a stored name value: trims, removes diacritics/tatweel/punctuation. */
export function cleanName(s: string): string {
  return s
    .replace(DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(/[^\p{Script=Arabic}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const ARABIC_LETTERS_ONLY = /^[ء-يٱ-ۓ\s]+$/;

export function isPlausibleArabicName(s: string): boolean {
  const v = s.trim();
  if (!v) return false;
  if (!ARABIC_LETTERS_ONLY.test(v)) return false;
  const words = v.split(/\s+/);
  if (words.length > 4) return false;
  return words.every((w) => w.length >= 2 || w === 'و');
}

/** Levenshtein distance (small strings). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  if (!max) return 1;
  return 1 - levenshtein(a, b) / max;
}

/** Converts Arabic-Indic digits to Western digits. */
export function toWesternDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}
