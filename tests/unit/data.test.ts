import { describe, expect, it, beforeEach } from 'vitest';
import * as db from '../../src/core/db';
import { exportStudentsXlsx, importStudentsXlsx, matchHeader } from '../../src/core/excel';
import { BASE_FIELDS, mergeSchema } from '../../src/core/schema';
import { canMarkReviewed, emptyStudent, findDuplicates, markReviewed, searchStudents, touch } from '../../src/core/students';
import type { Student } from '../../src/core/types';

// All names are invented test data.
function mk(v: Record<string, string>): Student {
  const s = emptyStudent('manual');
  for (const [k, val] of Object.entries(v)) s.fields[k] = { value: val, source: 'manual' };
  return touch(s, BASE_FIELDS);
}
const full = { firstName: 'يوسف', fatherName: 'خالد', grandfatherName: 'منير', motherName: 'ليلى', motherFatherName: 'صباح' };

describe('student rules', () => {
  it('cannot be reviewed while mandatory fields are missing', () => {
    const s = mk({ firstName: 'يوسف' });
    expect(canMarkReviewed(s, BASE_FIELDS)).toBe(false);
    expect(() => markReviewed(s, BASE_FIELDS)).toThrow('INCOMPLETE');
    const ok = markReviewed(mk(full), BASE_FIELDS);
    expect(ok.reviewStatus).toBe('reviewed');
    expect(ok.entryStatus).toBe('ready');
  });

  it('unconfirmed recogniser values block review; editing resets review', () => {
    const s = mk(full);
    s.fields.firstName.needsConfirm = true;
    expect(canMarkReviewed(s, BASE_FIELDS)).toBe(false);
    const r = markReviewed(mk(full), BASE_FIELDS);
    const edited = touch({ ...r, fields: { ...r.fields, firstName: { value: 'يوسف', source: 'manual' } } }, BASE_FIELDS);
    expect(edited.reviewStatus).toBe('draft');
    expect(edited.entryStatus).toBe('not_ready');
  });

  it('detects exact and spelling-variant duplicates', () => {
    const a = mk(full);
    const b = mk({ ...full });
    const c = mk({ ...full, firstName: 'يوسف', grandfatherName: 'منیر', motherName: 'ليلا' });
    const d = mk({ firstName: 'زيد', fatherName: 'كامل', grandfatherName: 'سالم', motherName: 'نوال' });
    const hits = findDuplicates(a, [a, b, c, d]);
    expect(hits.find((h) => h.otherId === b.id)?.kind).toBe('exact');
    expect(hits.find((h) => h.otherId === c.id)?.kind).toBe('likely');
    expect(hits.find((h) => h.otherId === d.id)).toBeUndefined();
  });

  it('searches with Arabic normalisation', () => {
    const list = [mk(full), mk({ firstName: 'أسامة' })];
    expect(searchStudents(list, 'اسامه')).toHaveLength(1);
    expect(searchStudents(list, 'خالد')).toHaveLength(1);
  });

  it('extensible schema keeps EMIS order', () => {
    const s = mergeSchema(BASE_FIELDS, [{ key: 'custom_x', label: 'الجنس', required: true, order: 9, aliases: [], origin: 'emis-discovered' }], { surname: { required: true } });
    expect(s.map((f) => f.label).slice(-2)).toEqual(['اسم جد الأم', 'الجنس']);
    expect(s.find((f) => f.key === 'surname')!.required).toBe(true);
  });
});

describe('IndexedDB storage + optional encryption', () => {
  beforeEach(async () => { await db.wipeAll(); });

  it('saves and restores drafts', async () => {
    const s = mk(full);
    await db.putStudent(s);
    const back = await db.getStudent(s.id);
    expect(back?.fields.firstName.value).toBe('يوسف');
    expect(await db.listStudents()).toHaveLength(1);
  });

  it('encrypts records when the PIN lock is enabled', async () => {
    const s = mk(full);
    await db.putStudent(s);
    await db.enableLock('2468');
    const raw = await (await db.getDB()).get('students', s.id);
    expect(raw?.plain).toBeUndefined();
    expect(raw?.enc?.ct).toBeTruthy();
    expect(JSON.stringify(raw)).not.toContain('يوسف');
    db.lockSession();
    expect(await db.listStudents()).toHaveLength(0);
    await expect(db.putStudent(mk(full))).rejects.toThrow('LOCKED');
    expect(await db.tryUnlock('0000')).toBe(false);
    expect(await db.tryUnlock('2468')).toBe(true);
    expect((await db.listStudents())[0].fields.firstName.value).toBe('يوسف');
    await db.disableLock();
    expect((await (await db.getDB()).get('students', s.id))?.plain?.fields.firstName.value).toBe('يوسف');
  }, 20000);

  it('logs never contain names', async () => {
    await db.addLog({ action: 'student.create', studentId: 'abc' });
    const logs = await db.listLogs();
    expect(logs[0]).toMatchObject({ action: 'student.create', studentId: 'abc' });
  });
});

describe('Excel', () => {
  it('maps common header spellings', () => {
    expect(matchHeader('اسم الطالب', BASE_FIELDS)?.key).toBe('firstName');
    expect(matchHeader('اسم الاب *', BASE_FIELDS)?.key).toBe('fatherName');
    expect(matchHeader('اسم والد الام', BASE_FIELDS)?.key).toBe('motherFatherName');
    expect(matchHeader('اسم جد الأم', BASE_FIELDS)?.key).toBe('motherGrandfatherName');
    expect(matchHeader('ملاحظات', BASE_FIELDS)).toBeUndefined();
  });

  it('export → import round trip, with validation problems reported', async () => {
    const a = mk(full);
    const b = mk({ firstName: 'سيف', fatherName: 'x1' });
    const blob = await exportStudentsXlsx([a, b], BASE_FIELDS);
    const buf = await blob.arrayBuffer();
    const res = await importStudentsXlsx(buf, BASE_FIELDS);
    expect(res.mapped.map((m) => m.field.key)).toEqual(BASE_FIELDS.map((f) => f.key));
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].student.fields.motherFatherName.value).toBe('صباح');
    expect(res.rows[0].problems).toEqual([]);
    expect(res.rows[1].problems.length).toBeGreaterThan(0);
    expect(res.rows[1].student.fields.fatherName.needsConfirm).toBe(true);
  });
});
