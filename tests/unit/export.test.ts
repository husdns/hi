import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { autoMap, buildRows, checkExport, exportCsv, exportXlsx, exportZip, generatedProfile, readTemplate, type ExportProfile } from '../../src/core/exportProfiles';
import { STAFF_FIELDS, STUDENT_FIELDS } from '../../src/core/schema';
import { emptyStudent } from '../../src/core/students';
import type { Student } from '../../src/core/types';

const fv = (value: string) => ({ value, source: 'manual' as const });
function student(names: Record<string, string>, reviewed = true): Student {
  const s = emptyStudent('manual', 'student');
  for (const [k, v] of Object.entries(names)) s.fields[k] = fv(v);
  s.reviewStatus = reviewed ? 'reviewed' : 'draft';
  return s;
}
const A = student({ firstName: 'عبد الله', fatherName: 'كاظم', grandfatherName: 'جاسم', surname: 'آل حسن', motherName: 'زهراء', motherFatherName: 'علي', birthDate: '2015-03-12', gender: 'ذكر', nationalId: '001234567890' });
const B = student({ firstName: 'مريم', fatherName: 'عبد الزهراء', grandfatherName: 'نور الدين', motherName: 'فاطمة', motherFatherName: 'حسين', birthDate: '2016-11-01', gender: 'أنثى', nationalId: '000045' });

async function readBack(blob: Blob) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer() as ArrayBuffer);
  return wb;
}

/** A synthetic "official-looking" import template – columns in a different order and wording, one extra column, a title row. */
async function fakeTemplate(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Students', { views: [{ rightToLeft: true }] });
  ws.getRow(1).getCell(1).value = 'قالب استيراد تجريبي (ليس رسمياً)';
  const headers = ['رقم البطاقة الوطنية', 'اسم الطالب', 'اسم الاب', 'اسم الجد', 'اللقب', 'اسم الام', 'اسم والد الام', 'تاريخ الميلاد', 'الجنس', 'الصف'];
  headers.forEach((h, i) => { ws.getRow(2).getCell(i + 1).value = h; });
  ws.getRow(2).font = { bold: true, color: { argb: 'FFFF0000' } };
  ws.getRow(3).getCell(1).value = 'مثال يُحذف';
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

describe('EMIS export profiles', () => {
  it('11. reads an uploaded template and maps its columns', async () => {
    const sheets = await readTemplate(await fakeTemplate());
    expect(sheets[0]).toMatchObject({ name: 'Students', headerRow: 2 });
    const map = autoMap(sheets[0].headers, STUDENT_FIELDS);
    expect(Object.fromEntries(map.map((m) => [m.header, m.fieldKey]))).toEqual({
      'رقم البطاقة الوطنية': 'nationalId', 'اسم الطالب': 'firstName', 'اسم الاب': 'fatherName', 'اسم الجد': 'grandfatherName', 'اللقب': 'surname',
      'اسم الام': 'motherName', 'اسم والد الام': 'motherFatherName', 'تاريخ الميلاد': 'birthDate', 'الجنس': 'gender', 'الصف': null,
    });
  });

  it('9 + 12. XLSX into the uploaded template: order, leading zeros, dates, Arabic intact after reopening', async () => {
    const tpl = await fakeTemplate();
    const sheets = await readTemplate(tpl);
    const p: ExportProfile = { id: 'p', name: 't', kind: 'student', source: 'uploaded', sheetName: 'Students', headerRow: 2, columns: autoMap(sheets[0].headers, STUDENT_FIELDS), dateFormat: 'dd/mm/yyyy', dateAs: 'text', createdAt: 0 };
    const wb = await readBack(await exportXlsx([A, B], STUDENT_FIELDS, p, tpl));
    const ws = wb.getWorksheet('Students')!;
    expect(ws.getRow(1).getCell(1).value).toBe('قالب استيراد تجريبي (ليس رسمياً)'); // template content kept
    expect(ws.getRow(2).getCell(2).value).toBe('اسم الطالب');
    expect(ws.getRow(2).font?.color?.argb).toBe('FFFF0000'); // template styling kept
    const r3 = ws.getRow(3), r4 = ws.getRow(4);
    expect(r3.getCell(1).value).toBe('001234567890');
    expect(r3.getCell(1).numFmt).toBe('@');
    expect(r3.getCell(2).value).toBe('عبد الله');
    expect(r3.getCell(5).value).toBe('آل حسن');
    expect(r3.getCell(8).value).toBe('12/03/2015');
    expect(r3.getCell(10).value ?? '').toBe(''); // unmapped column stays empty
    expect(r4.getCell(1).value).toBe('000045');
    expect(r4.getCell(3).value).toBe('عبد الزهراء');
    expect(r4.getCell(4).value).toBe('نور الدين');
    expect(ws.rowCount).toBe(4); // the sample row of the template was replaced
  });

  it('real Excel dates when asked', async () => {
    const p = { ...generatedProfile('student', STUDENT_FIELDS), dateAs: 'date' as const, dateFormat: 'dd/mm/yyyy' as const };
    const ws = (await readBack(await exportXlsx([A], STUDENT_FIELDS, p))).worksheets[0];
    const col = p.columns.find((c) => c.fieldKey === 'birthDate')!.col;
    const cell = ws.getRow(2).getCell(col);
    expect(cell.value).toBeInstanceOf(Date);
    expect((cell.value as Date).toISOString().slice(0, 10)).toBe('2015-03-12');
    expect(cell.numFmt).toBe('dd/mm/yyyy');
  });

  it('generated profile is labelled unofficial, RTL, one column per field (no merged fields)', async () => {
    const p = generatedProfile('student', STUDENT_FIELDS);
    expect(p.name).toContain('غير معتمد');
    expect(p.source).toBe('generated');
    expect(new Set(p.columns.map((c) => c.fieldKey)).size).toBe(STUDENT_FIELDS.length);
    const ws = (await readBack(await exportXlsx([A], STUDENT_FIELDS, p))).worksheets[0];
    expect(ws.views[0].rightToLeft).toBe(true);
    expect(buildRows([A], STUDENT_FIELDS, p)[0]).toContain('عبد الله');
  });

  it('10 + 12. CSV is UTF-8 with BOM and survives a round trip', async () => {
    const p = generatedProfile('student', STUDENT_FIELDS, 'dd/mm/yyyy');
    const blob = exportCsv([A, B], STUDENT_FIELDS, p);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(3));
    const lines = text.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0].startsWith('"الاسم","اسم الأب"')).toBe(true);
    expect(lines[1]).toContain('"عبد الله"');
    expect(lines[1]).toContain('"001234567890"');
    expect(lines[1]).toContain('"12/03/2015"');
    expect(lines[2]).toContain('"000045"');
  });

  it('12. ZIP of Excel files reopens with intact Arabic', async () => {
    const p = generatedProfile('student', STUDENT_FIELDS);
    const zip = await JSZip.loadAsync(await (await exportZip([A, B], STUDENT_FIELDS, p, { perFile: 1, baseName: 'طلاب' })).arrayBuffer());
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual(['طلاب-1.xlsx', 'طلاب-2.xlsx']);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await zip.file('طلاب-2.xlsx')!.async('arraybuffer'));
    expect(wb.worksheets[0].getRow(2).getCell(1).value).toBe('مريم');
  });

  it('never mixes students and staff, flags drafts and duplicated columns', () => {
    const staff = { ...student({ firstName: 'سلمى' }), kind: 'staff' as const };
    const p = generatedProfile('student', STUDENT_FIELDS);
    const issues = checkExport([A, staff, student({ firstName: 'زيد' }, false)], STUDENT_FIELDS, { ...p, columns: [...p.columns, { col: 99, header: 'x', fieldKey: 'firstName' }] });
    expect(issues.some((i) => i.level === 'bad' && i.text.includes('خلط'))).toBe(true);
    expect(issues.some((i) => i.text.includes('غير مُراجَع'))).toBe(true);
    expect(issues.some((i) => i.text.includes('أكثر من عمود'))).toBe(true);
    expect(generatedProfile('staff', STAFF_FIELDS).columns.some((c) => c.fieldKey === 'employeeNumber')).toBe(true);
  });
});
