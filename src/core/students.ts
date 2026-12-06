import { normalizeForMatch, similarity } from './arabic';
import type { FieldDef } from './schema';
import type { FieldSource, Student } from './types';

export function newId(): string {
  return crypto.randomUUID();
}

export function emptyStudent(origin: FieldSource): Student {
  const now = Date.now();
  return { id: newId(), fields: {}, reviewStatus: 'draft', entryStatus: 'not_ready', createdAt: now, updatedAt: now, origin };
}

export function missingRequired(s: Student, schema: FieldDef[]): FieldDef[] {
  return schema.filter((f) => f.required && !s.fields[f.key]?.value?.trim());
}

export function unconfirmed(s: Student, schema: FieldDef[]): FieldDef[] {
  return schema.filter((f) => s.fields[f.key]?.value && s.fields[f.key]?.needsConfirm);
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

export function markReviewed(s: Student, schema: FieldDef[]): Student {
  if (!canMarkReviewed(s, schema)) throw new Error('INCOMPLETE');
  return { ...s, reviewStatus: 'reviewed', entryStatus: s.entryStatus === 'not_ready' ? 'ready' : s.entryStatus, updatedAt: Date.now() };
}

export function displayName(s: Student): string {
  const f = s.fields;
  return [f.firstName?.value, f.fatherName?.value, f.grandfatherName?.value, f.surname?.value].filter(Boolean).join(' ') || 'طالب بلا اسم';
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
export function findDuplicates(target: Student, all: Student[]): DuplicateHit[] {
  const tk = identityKey(target);
  if (!target.fields.firstName?.value) return [];
  const hits: DuplicateHit[] = [];
  for (const o of all) {
    if (o.id === target.id || !o.fields.firstName?.value) continue;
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
  const nq = normalizeForMatch(q);
  if (!nq) return list;
  return list.filter((s) => normalizeForMatch(Object.values(s.fields).map((f) => f.value).join(' ')).includes(nq));
}
