/**
 * Layout-aware form reading (pure logic, no DOM).
 *
 * 1. identify the form type: student / staff, and a saved template if one matches;
 * 2. locate each field's value box: from the template zones, or by finding the
 *    printed label on the page and taking the area beside it (RTL: to the left)
 *    or under it;
 * 3. the caller crops each box, reads it on its own and maps it to the field.
 */
import { normalizeForMatch } from './arabic';
import { STAFF_FIELDS, STUDENT_FIELDS, type FieldDef, type RecordKind } from './schema';

export interface Box { x: number; y: number; w: number; h: number }
export interface LWord { text: string; confidence: number; bbox: Box }
export interface LLine { text: string; confidence: number; bbox: Box; words: LWord[] }

export interface Zone {
  key: string;
  /** rectangle as fractions of the page (0..1) */
  rect: Box;
}

export interface FormTemplate {
  id: string;
  name: string;
  kind: RecordKind;
  zones: Zone[];
  /** normalised words printed on the form, used to recognise it again */
  keywords: string[];
  createdAt: number;
}

export interface Located {
  key: string;
  /** value box in page pixels */
  box: Box;
  /** label box (when found by label) */
  label?: Box;
  how: 'template' | 'label-right' | 'label-below';
  /** words of the full-page reading that fall inside the value box */
  words: LWord[];
}

const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
export const unionAll = (bs: Box[]): Box | undefined => bs.reduce<Box | undefined>((u, b) => (u ? union(u, b) : b), undefined);

function centerInside(b: Box, r: Box) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
}

interface Phrase { key: string; words: string[] }

function phrasesFor(schema: FieldDef[]): Phrase[] {
  const out: Phrase[] = [];
  for (const f of schema) {
    const all = new Set([f.label, f.emisLabel ?? '', ...f.aliases].filter(Boolean));
    for (const a of all) {
      const words = normalizeForMatch(a).split(' ').filter(Boolean);
      // one-word aliases such as "ابوه" are speech shortcuts, not printed labels: need ≥ 2 words or the label itself
      if (words.length >= 2 || a === f.label || a === f.emisLabel) out.push({ key: f.key, words });
    }
  }
  return out.sort((a, b) => b.words.length - a.words.length || b.words.join('').length - a.words.join('').length);
}

/** Finds printed field labels on the page and the value box that belongs to each. */
export function locateByLabels(lines: LLine[], schema: FieldDef[], page: { width: number; height: number }): Located[] {
  const phrases = phrasesFor(schema);
  type Hit = { key: string; line: LLine; box: Box; first: number; last: number };
  const hits: Hit[] = [];
  const taken = new Set<string>();
  for (const line of lines) {
    const norm = line.words.map((w) => normalizeForMatch(w.text));
    for (let i = 0; i < norm.length; ) {
      // Tesseract returns words in reading order (right → left for Arabic)
      const p = phrases.find((ph) => !taken.has(ph.key) && ph.words.every((w, k) => norm[i + k] === w || (k === ph.words.length - 1 && norm[i + k]?.replace(/\s/g, '') === w)));
      if (p) {
        const ws = line.words.slice(i, i + p.words.length);
        hits.push({ key: p.key, line, box: unionAll(ws.map((w) => w.bbox))!, first: i, last: i + p.words.length - 1 });
        taken.add(p.key);
        i += p.words.length;
      } else i++;
    }
  }
  const out: Located[] = [];
  const allWords = lines.flatMap((l) => l.words);
  for (const h of hits) {
    const lh = Math.max(h.box.h, h.line.bbox.h * 0.8, 12);
    // other labels on the same line, left of this one (RTL): the value stops at the nearest one
    const leftLabels = hits.filter((o) => o !== h && o.line === h.line && o.box.x + o.box.w <= h.box.x + 2);
    const stop = leftLabels.length ? Math.max(...leftLabels.map((o) => o.box.x + o.box.w)) : Math.max(0, h.line.bbox.x - lh * 6);
    const left = Math.max(0, Math.min(stop, h.box.x - lh * 0.5));
    const width = h.box.x - left - lh * 0.15;
    let box: Box, how: Located['how'];
    if (width >= lh * 1.5) {
      box = { x: left + 2, y: h.line.bbox.y - lh * 0.45, w: width, h: h.line.bbox.h + lh * 0.9 };
      how = 'label-right';
    } else {
      box = { x: Math.max(0, h.box.x - lh * 8), y: h.line.bbox.y + h.line.bbox.h, w: h.box.w + lh * 8, h: lh * 1.8 };
      how = 'label-below';
    }
    box = clampBox(box, page);
    const labelWords = new Set(h.line.words.slice(h.first, h.last + 1));
    const words = allWords.filter((w) => !labelWords.has(w) && centerInside(w.bbox, box) && !hits.some((o) => centerInside(w.bbox, o.box)));
    out.push({ key: h.key, box, label: h.box, how, words });
  }
  return out;
}

export function clampBox(b: Box, page: { width: number; height: number }): Box {
  const x = Math.max(0, Math.min(page.width - 1, b.x)), y = Math.max(0, Math.min(page.height - 1, b.y));
  return { x, y, w: Math.max(1, Math.min(page.width - x, b.w)), h: Math.max(1, Math.min(page.height - y, b.h)) };
}

export function locateByTemplate(t: FormTemplate, lines: LLine[], page: { width: number; height: number }): Located[] {
  const allWords = lines.flatMap((l) => l.words);
  return t.zones.map((z) => {
    const box = clampBox({ x: z.rect.x * page.width, y: z.rect.y * page.height, w: z.rect.w * page.width, h: z.rect.h * page.height }, page);
    return { key: z.key, box, how: 'template' as const, words: allWords.filter((w) => centerInside(w.bbox, box)) };
  });
}

export function toZones(found: Located[], page: { width: number; height: number }): Zone[] {
  return found.map((f) => ({ key: f.key, rect: { x: f.box.x / page.width, y: f.box.y / page.height, w: f.box.w / page.width, h: f.box.h / page.height } }));
}

/**
 * Printed words (≥ 3 letters, confident) that identify a form layout. Words
 * inside value boxes (the person's data) are excluded so a template never
 * stores anyone's name.
 */
export function pageKeywords(lines: LLine[], exclude: Box[] = []): string[] {
  const set = new Set<string>();
  for (const l of lines) for (const w of l.words) {
    if (exclude.some((b) => centerInside(w.bbox, b))) continue;
    const n = normalizeForMatch(w.text);
    if (n.length >= 3 && w.confidence >= 0.7 && /^\p{Script=Arabic}+$/u.test(n)) set.add(n);
  }
  return [...set].slice(0, 120);
}

/** Best matching saved template (≥ 35 % keyword overlap), or undefined. */
export function identifyTemplate(lines: LLine[], templates: FormTemplate[]): { template: FormTemplate; score: number } | undefined {
  const kw = new Set(pageKeywords(lines));
  if (!kw.size) return undefined;
  let best: { template: FormTemplate; score: number } | undefined;
  for (const t of templates) {
    if (!t.keywords.length) continue;
    const inter = t.keywords.filter((k) => kw.has(k)).length;
    const score = inter / Math.min(t.keywords.length, Math.max(kw.size, 1));
    if (score >= 0.35 && (!best || score > best.score)) best = { template: t, score };
  }
  return best;
}

const STAFF_ONLY = STAFF_FIELDS.filter((f) => !STUDENT_FIELDS.some((s) => s.key === f.key));
const STAFF_WORDS = ['موظف', 'الموظف', 'التدريسي', 'تدريسي', 'الكادر', 'الوظيفي', 'المعلم', 'المدرس', 'التعيين'];
const STUDENT_WORDS = ['طالب', 'الطالب', 'الطالبه', 'التلميذ', 'تلميذ', 'الصف', 'المرحله', 'ولي'];

/**
 * Student or staff form? Counts staff-only field labels and typical words.
 * Returns undefined when the page gives no clear signal (the UI then asks).
 */
export function detectKind(lines: LLine[]): RecordKind | undefined {
  const text = ' ' + lines.map((l) => normalizeForMatch(l.text)).join(' ') + ' ';
  let staff = 0, student = 0;
  for (const f of STAFF_ONLY) if (text.includes(' ' + normalizeForMatch(f.label) + ' ')) staff += 2;
  for (const w of STAFF_WORDS) if (text.includes(' ' + w + ' ')) staff++;
  for (const w of STUDENT_WORDS) if (text.includes(' ' + w + ' ')) student++;
  if (staff >= 2 && staff > student) return 'staff';
  if (student >= 1 && student > staff) return 'student';
  return undefined;
}
