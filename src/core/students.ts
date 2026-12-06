import { normalizeForMatch, similarity, toWesternDigits } from './arabic';
import type { FieldDef, RecordKind } from './schema';
import type { FieldSource, FieldValue, Student } from './types';

export const kindOf = (s: Pick<Student, 'kind'>): RecordKind => s.kind ?? 'student';

export function newId(): string {
  return crypto.randomUUID();
}

export function emptyStudent(origin: FieldSource, kind: RecordKind = 'student'): Student {
  const now = Date.now();
  return { id: newId(), kind, fields: {}, reviewStatus: 'draft', entryStatus: 'not_ready', createdAt: now, updatedAt: now, origin };
}

/* ---------------- trust ---------------- */

export type Trust = 'good' | 'review' | 'unreliable' | 'user';
export const TRUST_LABEL: Record<Trust, string> = { good: 'قراءة جيدة', review: 'تحتاج مراجعة', unreliable: 'قراءة غير موثوقة', user: 'مُدخلة/مؤكدة من المستخدم' };

/** below this an engine reading is "unreliable" whatever the user threshold is */
export const UNRELIABLE_BELOW = 0.4;

/**
 * Trust of one field value. Uses only what the engine actually reported:
 * no confidence → never "good" (unless two engines agreed exactly).
 */
export function trustOf(v: FieldValue | undefined, minConfidence: number): Trust | null {
  if (!v || !v.value && !v.invalid) return null;
  if (v.source === 'manual' || v.acceptedByUser) return 'user';
  if (v.invalid) return 'unreliable';
  const c = v.confidence;
  if (c !== undefined && c > 0) {
    if (c < UNRELIABLE_BELOW) return 'unreliable';
    if (c >= minConfidence) return v.needsConfirm && !v.agreed ? 'review' : 'good';
    return v.agreed ? 'good' : 'review';
  }
  if (v.agreed) return 'good';
  return v.source === 'excel' && !v.needsConfirm ? 'user' : 'review';
}

/** needsConfirm flag for a freshly machine-read value: only "good" is auto-accepted. */
export function needsConfirmFor(v: FieldValue, minConfidence: number): boolean {
  return trustOf(v, minConfidence) !== 'good';
}

export function missingRequired(s: Student, schema: FieldDef[]): FieldDef[] {
  return schema.filter((f) => f.required && !s.fields[f.key]?.value?.trim());
}

export function unconfirmed(s: Student, schema: FieldDef[]): FieldDef[] {
  return schema.filter((f) => (s.fields[f.key]?.value || s.fields[f.key]?.invalid) && s.fields[f.key]?.needsConfirm);
}

export function canMarkReviewed(s: Student, schema: FieldDef[]) {
  return missingRequired(s, schema).length === 0 && unconfirmed(s, schema).length === 0;
}

/** Recomputes entryStatus after any change; an edit always drops back to draft. */
export function touch(s: Student, schema: FieldDef[], opts: { keepReview?: boolean } = {}): Student {
  const next: Student = { ...s, updatedAt: Date.now() };
  if (!opts.keepReview) next.reviewStatus = 'draft';
  const complete = canMarkReviewed(next, schema);
  if (next.reviewStatus === 'reviewed' && complete) {
    if (next.entryStatus === 'not_ready') next.entryStatus = 'ready';
  } else {
    next.reviewStatus = 'draft';
    next.entryStatus = 'not_ready';
  }
  return next;
}

export function stripCrops(s: Student): Student {
  const fields: Student['fields'] = {};
  for (const [k, v] of Object.entries(s.fields)) { const { crop: _c, ...rest } = v; fields[k] = rest; }
  return { ...s, fields };
}

export function markReviewed(s: Student, schema: FieldDef[], opts: { dropCrops?: boolean } = {}): Student {
  if (!canMarkReviewed(s, schema)) throw new Error('INCOMPLETE');
  const next: Student = { ...s, reviewStatus: 'reviewed', entryStatus: s.entryStatus === 'not_ready' ? 'ready' : s.entryStatus, updatedAt: Date.now() };
  return opts.dropCrops ? stripCrops(next) : next;
}

export function displayName(s: Student): string {
  const f = s.fields;
  return [f.firstName?.value, f.fatherName?.value, f.grandfatherName?.value, f.surname?.value].filter(Boolean).join(' ') || (kindOf(s) === 'staff' ? 'موظف بلا اسم' : 'طالب بلا اسم');
}

/* ---------------- duplicates ---------------- */

const DUP_KEYS = ['firstName', 'fatherName', 'grandfatherName', 'motherName'];

export function identityKey(s: Student): string {
  return DUP_KEYS.map((k) => normalizeForMatch(s.fields[k]?.value ?? '').replace(/\s+/g, '')).join('|');
}

export interface DuplicateHit { otherId: string; score: number; kind: 'exact' | 'likely' }

/**
 * exact  – same name, father, grandfather and mother after normalisation
 * likely – ≥ 0.88 similarity across those fields (spelling variants such as
 *          ة/ه, أ/ا, or one missing letter), and the first name present on both.
 */
const UNIQUE_KEYS = ['nationalId', 'employeeNumber'];

export function findDuplicates(target: Student, all: Student[]): DuplicateHit[] {
  const tk = identityKey(target);
  const kind = kindOf(target);
  const hits: DuplicateHit[] = [];
  // same national card / employee number = same person, whatever the spelling of the name
  for (const o of all) {
    if (o.id === target.id || kindOf(o) !== kind) continue;
    if (UNIQUE_KEYS.some((k) => target.fields[k]?.value && target.fields[k].value === o.fields[k]?.value)) hits.push({ otherId: o.id, score: 1, kind: 'exact' });
  }
  if (!target.fields.firstName?.value) return hits;
  for (const o of all) {
    if (o.id === target.id || !o.fields.firstName?.value || kindOf(o) !== kind || hits.some((h) => h.otherId === o.id)) continue;
    const ok = identityKey(o);
    if (ok === tk) { hits.push({ otherId: o.id, score: 1, kind: 'exact' }); continue; }
    const parts = DUP_KEYS.map((k) => {
      const a = normalizeForMatch(target.fields[k]?.value ?? '').replace(/\s+/g, '');
      const b = normalizeForMatch(o.fields[k]?.value ?? '').replace(/\s+/g, '');
      if (!a && !b) return null;
      return similarity(a, b);
    }).filter((x): x is number => x !== null);
    if (parts.length < 2) continue;
    const score = parts.reduce((a, b) => a + b, 0) / parts.length;
    if (score >= 0.88 && Math.min(...parts) >= 0.6) hits.push({ otherId: o.id, score, kind: 'likely' });
  }
  return hits.sort((a, b) => b.score - a.score);
}

export function searchStudents(list: Student[], q: string): Student[] {
  const nq = normalizeForMatch(toWesternDigits(q));
  if (!nq) return list;
  return list.filter((s) => normalizeForMatch(Object.values(s.fields).map((f) => f.value).join(' ')).includes(nq));
}
