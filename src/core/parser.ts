/**
 * Turns free Arabic / Iraqi-dialect text (from speech or OCR) into structured
 * student fields.
 *
 * Design rules (from the spec):
 *  - never guess: a value is only taken when it follows an explicit field
 *    keyword (or, in guided mode, when the user is answering one field);
 *  - anything implausible (digits, Latin, too many words, empty) is returned
 *    as `unclear` so the UI asks the user to say it again;
 *  - low recogniser confidence marks the field `needsConfirm`.
 */
import { cleanName, normalizeForMatch } from './arabic';
import { checkValue, fieldType } from './fieldTypes';
import type { FieldDef, FieldKey } from './schema';

export type VoiceCommand =
  | { type: 'newStudent' }
  | { type: 'newStaff' }
  | { type: 'deleteDraft' }
  | { type: 'nextField' }
  | { type: 'review' }
  | { type: 'saveDraft' }
  | { type: 'edit'; field: FieldKey };

export interface ParsedField {
  key: FieldKey;
  value: string;
  /** 0..1 when known */
  confidence?: number;
  status: 'ok' | 'needsConfirm' | 'unclear';
  reason?: string;
  /** raw words as heard/read before cleaning */
  raw: string;
  corrected?: boolean;
  /** validation warning that does not block the value */
  warn?: string;
}

export interface ParseResult {
  fields: Record<FieldKey, ParsedField>;
  commands: VoiceCommand[];
  /** words that were not attached to any field */
  leftover: string;
}

export interface Segment {
  text: string;
  confidence?: number;
  /** OCR word-level segments: do not treat the end of this segment as a separator */
  noStop?: boolean;
}

interface Tok {
  orig: string;
  norm: string;
  seg: number;
  /** true when a separator (، . , newline) followed this token */
  stop: boolean;
}

const FILLERS = new Set(['هو', 'هي', 'يكون', 'تكون', 'كان', 'كانت', 'اسمه', 'اسمها', 'اسم', 'يعني', 'هذا', 'هاي', 'بس', 'شي', 'ال', 'الى', 'الي', 'لي', 'خليه', 'خليها', 'صار', 'يصير', 'تصير', 'بدال', 'بدل', 'رقم', 'رقمه', 'رقمها']);
/** "صحح اسم الأب إلى علي" / "غير … الى …" */
const CORRECT_VERBS = ['صحح', 'صحيح', 'تصحيح', 'عدل', 'تعديل', 'غير', 'بدل'];
const CORRECTION = new Set(['لا', 'لالا', 'قصدي', 'اقصد', 'عفوا', 'مو', 'بالعكس', 'اسف', 'اسفه']);
const FULL_NAME_ALIASES = ['الاسم الرباعي', 'الاسم الثلاثي', 'الاسم الكامل', 'اسمه الكامل', 'اسمها الكامل', 'اسم الطالب الرباعي', 'اسم الطالب الثلاثي', 'الاسم الرباعي للطالب'];
const FULL_NAME_KEY = '__fullName';
const JOIN_NEXT = new Set(['عبد', 'ابو', 'ام', 'بنت']);
const JOIN_PREV = new Set(['الدين', 'الله', 'الهدى', 'الهدي', 'الزهراء', 'الزهرا', 'الرحمن', 'الحسين', 'الحسن', 'الزهره', 'الامير', 'الرضا', 'الكريم', 'العباس', 'الجبار', 'الستار', 'الامام']);

type Phrase = { words: string[]; kind: 'field'; key: FieldKey } | { words: string[]; kind: 'cmd'; make: (next?: FieldKey) => VoiceCommand | null };

const COMMANDS: { phrase: string; make: (next?: FieldKey) => VoiceCommand | null }[] = [
  { phrase: 'طالب جديد', make: () => ({ type: 'newStudent' }) },
  { phrase: 'موظف جديد', make: () => ({ type: 'newStaff' }) },
  { phrase: 'موظفه جديده', make: () => ({ type: 'newStaff' }) },
  { phrase: 'تدريسي جديد', make: () => ({ type: 'newStaff' }) },
  { phrase: 'تدريسيه جديده', make: () => ({ type: 'newStaff' }) },
  { phrase: 'طالبه جديده', make: () => ({ type: 'newStudent' }) },
  { phrase: 'حذف المسوده', make: () => ({ type: 'deleteDraft' }) },
  { phrase: 'احذف المسوده', make: () => ({ type: 'deleteDraft' }) },
  { phrase: 'امسح المسوده', make: () => ({ type: 'deleteDraft' }) },
  { phrase: 'الحقل التالي', make: () => ({ type: 'nextField' }) },
  { phrase: 'انتقل للحقل التالي', make: () => ({ type: 'nextField' }) },
  { phrase: 'الانتقال للحقل التالي', make: () => ({ type: 'nextField' }) },
  { phrase: 'التالي', make: () => ({ type: 'nextField' }) },
  { phrase: 'مراجعه البيانات', make: () => ({ type: 'review' }) },
  { phrase: 'راجع البيانات', make: () => ({ type: 'review' }) },
  { phrase: 'مراجعه', make: () => ({ type: 'review' }) },
  { phrase: 'حفظ المسوده', make: () => ({ type: 'saveDraft' }) },
  { phrase: 'احفظ المسوده', make: () => ({ type: 'saveDraft' }) },
  { phrase: 'احفظ', make: () => ({ type: 'saveDraft' }) },
  ...CORRECT_VERBS.map((phrase) => ({ phrase, make: (next?: FieldKey): VoiceCommand | null => (next ? { type: 'edit', field: next } : null) })),
];

const DOT = '\u2024';
const COLON = '\ua789';

function tokenize(segments: Segment[]): Tok[] {
  const toks: Tok[] = [];
  segments.forEach((s, seg) => {
    // keep dots inside e-mails, dates (12.3.2015) and decimals: they are not sentence separators
    const text = s.text.replace(/(?<=[\p{L}\p{N}])[.:](?=[\p{L}\p{N}])/gu, (c) => (c === '.' ? DOT : COLON));
    const parts = text.split(/([،,.؛;:\n|]+)/);
    for (const part of parts) {
      if (/^[،,.؛;:\n|]+$/.test(part)) {
        if (toks.length && !part.includes(':')) toks[toks.length - 1].stop = true;
        continue;
      }
      for (const w of part.split(/\s+/)) {
        if (!w) continue;
        const orig = w.replaceAll(DOT, '.').replaceAll(COLON, ':');
        const norm = normalizeForMatch(orig) || (/[\p{N}]/u.test(orig) ? orig : '');
        if (!norm) continue;
        toks.push({ orig, norm, seg, stop: false });
      }
    }
    if (toks.length && !s.noStop) toks[toks.length - 1].stop = true;
  });
  return toks;
}

function buildPhrases(fields: FieldDef[], withCommands: boolean): Phrase[] {
  const phrases: Phrase[] = [];
  for (const f of fields) {
    const all = new Set([...f.aliases, f.label, f.emisLabel ?? ''].filter(Boolean));
    for (const a of all) phrases.push({ kind: 'field', key: f.key, words: normalizeForMatch(a).split(' ') });
  }
  for (const a of FULL_NAME_ALIASES) phrases.push({ kind: 'field', key: FULL_NAME_KEY, words: normalizeForMatch(a).split(' ') });
  if (withCommands) for (const c of COMMANDS) phrases.push({ kind: 'cmd', make: c.make, words: normalizeForMatch(c.phrase).split(' ') });
  // longest first so "اسم جد الاب" beats "اسم الجد"/"الاب"
  return phrases.sort((a, b) => b.words.length - a.words.length || b.words.join('').length - a.words.join('').length);
}

function matchAt(toks: Tok[], i: number, words: string[]): boolean {
  for (let k = 0; k < words.length; k++) {
    const t = toks[i + k];
    if (!t) return false;
    let n = t.norm;
    // allow the conjunction "و" glued to the first word: "واسم الاب"
    if (k === 0 && n !== words[0] && n.startsWith('و') && n.slice(1) === words[0]) n = n.slice(1);
    // allow "ل/لل" prefixes on later words: "للحقل"
    if (n !== words[k]) return false;
    // a separator inside a phrase breaks it
    if (k < words.length - 1 && t.stop) return false;
  }
  return true;
}

export function splitFullName(value: string): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const n = normalizeForMatch(words[i]);
    if (JOIN_NEXT.has(n) && i + 1 < words.length) {
      parts.push(`${words[i]} ${words[i + 1]}`);
      i++;
    } else if (parts.length && JOIN_PREV.has(n)) {
      parts[parts.length - 1] += ` ${words[i]}`;
    } else parts.push(words[i]);
  }
  return parts;
}

export interface ParseOptions {
  /** recogniser confidence under this marks a field needsConfirm (0..1) */
  minConfidence?: number;
  /** parse voice commands too (voice only) */
  commands?: boolean;
}

export function parseStudentText(input: string | Segment[], fields: FieldDef[], opts: ParseOptions = {}): ParseResult {
  const segments: Segment[] = typeof input === 'string' ? [{ text: input }] : input;
  const minConf = opts.minConfidence ?? 0.6;
  const toks = tokenize(segments);
  const phrases = buildPhrases(fields, opts.commands ?? false);

  type Hit = { start: number; end: number; phrase: Phrase };
  const hits: Hit[] = [];
  for (let i = 0; i < toks.length; ) {
    const p = phrases.find((ph) => matchAt(toks, i, ph.words));
    if (p) {
      hits.push({ start: i, end: i + p.words.length, phrase: p });
      i += p.words.length;
    } else i++;
  }

  const result: ParseResult = { fields: {}, commands: [], leftover: '' };
  const used = new Array(toks.length).fill(false);
  hits.forEach((h) => { for (let k = h.start; k < h.end; k++) used[k] = true; });

  let correctNext = false;
  const defs = new Map(fields.map((f) => [f.key, f]));
  for (let hi = 0; hi < hits.length; hi++) {
    const h = hits[hi];
    const nextHit = hits[hi + 1];
    if (h.phrase.kind === 'cmd') {
      const nextField = nextHit && nextHit.start === h.end && nextHit.phrase.kind === 'field' ? nextHit.phrase.key : undefined;
      const cmd = h.phrase.make(nextField);
      if (cmd?.type === 'edit') correctNext = true;
      if (cmd) result.commands.push(cmd);
      else for (let k = h.start; k < h.end; k++) used[k] = false; // e.g. "غير" used as a normal word
      continue;
    }
    // value = tokens after the keyword until the next keyword or a separator
    const limit = nextHit ? nextHit.start : toks.length;
    let s = h.end;
    while (s < limit && FILLERS.has(toks[s].norm)) { used[s] = true; s++; }
    let e = s;
    const isFull = h.phrase.key === FULL_NAME_KEY;
    const explicitFix = correctNext;
    correctNext = false;
    while (e < limit) {
      e++;
      if (toks[e - 1].stop && !isFull) break;
      if (toks[e - 1].stop && isFull) break;
    }
    let span = toks.slice(s, e);
    for (let k = s; k < e; k++) used[k] = true;
    // self-correction: "علي لا لا حسين" -> "حسين"
    let corrected = false;
    let lastCorr = -1;
    span.forEach((t, idx) => { if (CORRECTION.has(t.norm)) lastCorr = idx; });
    if (lastCorr >= 0 && lastCorr < span.length - 1) { span = span.slice(lastCorr + 1); corrected = true; }
    // drop dangling conjunction at the end
    while (span.length && (span[span.length - 1].norm === 'و' || CORRECTION.has(span[span.length - 1].norm))) span = span.slice(0, -1);

    const raw = span.map((t) => t.orig).join(' ');
    const segConf = span.reduce<number | undefined>((m, t) => {
      const c = segments[t.seg]?.confidence;
      if (c === undefined || c === 0) return m; // Chrome on Android often reports 0 = unknown
      return m === undefined ? c : Math.min(m, c);
    }, undefined);

    if (isFull) {
      const parts = splitFullName(cleanName(raw));
      const keys = ['firstName', 'fatherName', 'grandfatherName', 'fatherGrandfatherName'].filter((k) => fields.some((f) => f.key === k));
      if (parts.length < 2 || parts.length > keys.length) {
        result.fields.firstName = { key: 'firstName', value: '', raw, status: 'unclear', reason: 'الاسم الكامل غير واضح، قل كل جزء مع اسم حقله', confidence: segConf };
        continue;
      }
      parts.forEach((p, idx) => assign(result, defs.get(keys[idx]), keys[idx], p, segConf, minConf, corrected || explicitFix));
      continue;
    }
    assign(result, defs.get(h.phrase.key), h.phrase.key, raw, segConf, minConf, corrected || explicitFix);
  }

  result.leftover = toks.filter((_, i) => !used[i]).map((t) => t.orig).join(' ');
  return result;
}

function assign(res: ParseResult, def: FieldDef | undefined, key: FieldKey, raw: string, conf: number | undefined, minConf: number, corrected: boolean) {
  const prev = res.fields[key];
  let status: ParsedField['status'] = 'ok';
  let reason: string | undefined;
  let warn: string | undefined;
  let value = '';
  if (!raw.trim()) { status = 'unclear'; reason = fieldType(def) === 'name' ? 'لم يُسمع اسم بعد كلمة الحقل' : 'لم تُسمع قيمة بعد كلمة الحقل'; }
  else {
    const c = checkValue(def, raw);
    if (!c.ok) { status = 'unclear'; reason = c.reason; }
    else { value = c.value; warn = c.warn; }
  }
  if (status === 'ok' && conf !== undefined && conf < minConf) { status = 'needsConfirm'; reason = 'ثقة التعرّف منخفضة، تأكد من القيمة'; }
  if (status === 'ok' && warn) { status = 'needsConfirm'; reason = warn; }
  res.fields[key] = { key, value, raw, confidence: conf, status, reason, warn, corrected: corrected || !!prev };
}

/** Guided mode: the whole utterance is the value of the active field. */
export function parseSingleValue(input: string | Segment[], key: FieldKey, minConfidence = 0.6, def?: FieldDef): ParsedField {
  const segments: Segment[] = typeof input === 'string' ? [{ text: input }] : input;
  const raw = segments.map((s) => s.text).join(' ').trim();
  const confs = segments.map((s) => s.confidence).filter((c): c is number => c !== undefined && c > 0);
  const conf = confs.length ? Math.min(...confs) : undefined;
  const res: ParseResult = { fields: {}, commands: [], leftover: '' };
  // strip fillers at the start ("اسمه علي")
  const words = raw.split(/\s+/).filter(Boolean);
  while (words.length && FILLERS.has(normalizeForMatch(words[0]))) words.shift();
  let w = words;
  const lastCorr = w.map((x) => normalizeForMatch(x)).map((n) => CORRECTION.has(n)).lastIndexOf(true);
  if (lastCorr >= 0 && lastCorr < w.length - 1) w = w.slice(lastCorr + 1);
  const r = w.join(' ');
  assign(res, def ?? { key, label: key, required: false, order: 0, aliases: [], origin: 'user' }, key, r, conf, minConfidence, lastCorr >= 0);
  return res.fields[key];
}
