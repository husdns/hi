/** Excel import / export (ExcelJS, loaded on demand to keep first load light). */
import { normalizeForMatch } from './arabic';
import { checkValue, fieldType } from './fieldTypes';
import type { FieldDef, RecordKind } from './schema';
import { emptyStudent, touch } from './students';
import type { Student } from './types';

export async function loadExcel() {
  const mod = await import('exceljs');
  return (mod as unknown as { default?: typeof import('exceljs') }).default ?? mod;
}

const STATUS_LABEL = { not_ready: 'غير جاهز', ready: 'جاهز للإدخال', sent: 'قيد التعبئة', entered: 'أُدخل في EMIS' } as const;
const REVIEW_LABEL = { draft: 'مسودة', reviewed: 'تمت المراجعة' } as const;

export async function exportStudentsXlsx(students: Student[], schema: FieldDef[], opts: { template?: boolean; kind?: RecordKind } = {}): Promise<Blob> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EMIS Epic Voice Assistant';
  const ws = wb.addWorksheet(opts.kind === 'staff' ? 'الموظفون' : 'الطلاب', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  const cols = [
    { header: 'ت', key: '__n', width: 6 },
    ...schema.map((f) => ({ header: f.label + (f.required ? ' *' : ''), key: f.key, width: 18 })),
    ...(opts.template ? [] : [
      { header: 'حالة المراجعة', key: '__review', width: 16 },
      { header: 'حالة الإدخال', key: '__entry', width: 16 },
      { header: 'تاريخ الإنشاء', key: '__created', width: 20 },
      { header: 'المعرف الداخلي', key: '__id', width: 38 },
    ]),
  ];
  ws.columns = cols;
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF13224A' } };
  head.alignment = { horizontal: 'center', vertical: 'middle' };
  head.height = 22;
  students.forEach((s, i) => {
    const row: Record<string, unknown> = { __n: i + 1 };
    for (const f of schema) row[f.key] = s.fields[f.key]?.value ?? '';
    if (!opts.template) {
      row.__review = REVIEW_LABEL[s.reviewStatus];
      row.__entry = STATUS_LABEL[s.entryStatus];
      row.__created = new Date(s.createdAt);
      row.__id = s.id;
    }
    ws.addRow(row);
  });
  if (!opts.template) ws.getColumn('__created').numFmt = 'yyyy-mm-dd hh:mm';
  // numbers that are identifiers keep their leading zeros: stored and formatted as text
  for (const f of schema) if (['id', 'phone', 'code', 'date', 'year'].includes(fieldType(f))) ws.getColumn(f.key).numFmt = '@';
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export interface ImportRow {
  rowNumber: number;
  student: Student;
  problems: string[];
}

export interface ImportResult {
  rows: ImportRow[];
  mapped: { column: number; header: string; field: FieldDef }[];
  unmappedHeaders: string[];
  sheetName: string;
}

/** Finds the schema field a column header refers to (label, aliases, "*" ignored). */
export function matchHeader(header: string, schema: FieldDef[]): FieldDef | undefined {
  const h = normalizeForMatch(header.replace('*', ''));
  if (!h) return undefined;
  // exact label / alias first, then longest alias contained in the header
  for (const f of schema) {
    if (normalizeForMatch(f.label) === h || f.aliases.some((a) => normalizeForMatch(a) === h)) return f;
  }
  let best: { f: FieldDef; len: number } | undefined;
  for (const f of schema) {
    for (const a of [f.label, ...f.aliases]) {
      const na = normalizeForMatch(a);
      if (na.length >= 3 && h.includes(na) && (!best || na.length > best.len)) best = { f, len: na.length };
    }
  }
  return best?.f;
}

function cellText(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'object') {
    const o = v as { text?: string; richText?: { text: string }[]; result?: unknown };
    if (o.richText) return o.richText.map((r) => r.text).join('');
    if (o.text) return String(o.text);
    if (o.result != null) return String(o.result);
    return '';
  }
  return String(v);
}

export async function importStudentsXlsx(data: ArrayBuffer, schema: FieldDef[], kind: RecordKind = 'student'): Promise<ImportResult> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('NO_SHEET');

  // header row = first row (within the first 10) that maps at least 2 fields
  let headerRow = 0;
  let mapped: ImportResult['mapped'] = [];
  let unmapped: string[] = [];
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const m: ImportResult['mapped'] = [];
    const u: string[] = [];
    row.eachCell((cell, col) => {
      const text = cellText(cell.value).trim();
      if (!text) return;
      const f = matchHeader(text, schema);
      if (f && !m.some((x) => x.field.key === f.key)) m.push({ column: col, header: text, field: f });
      else u.push(text);
    });
    if (m.length >= 2) { headerRow = r; mapped = m; unmapped = u; break; }
  }
  if (!headerRow) throw new Error('NO_HEADER');

  const rows: ImportRow[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const s = emptyStudent('excel', kind);
    const problems: string[] = [];
    let any = false;
    for (const m of mapped) {
      const cell = row.getCell(m.column).value;
      const raw = (cell instanceof Date ? cell.toISOString().slice(0, 10) : cellText(cell)).trim();
      if (!raw) continue;
      any = true;
      const c = checkValue(m.field, raw);
      if (!c.ok) problems.push(`«${m.field.label}» ${c.reason ?? 'قيمة غير صالحة'}`);
      else if (c.warn) problems.push(`«${m.field.label}» ${c.warn}`);
      s.fields[m.field.key] = c.ok ? { value: c.value, source: 'excel', raw, needsConfirm: !!c.warn } : { value: '', invalid: raw, raw, source: 'excel', needsConfirm: true };
    }
    if (!any) continue;
    for (const f of schema) if (f.required && !s.fields[f.key]?.value) problems.push(`«${f.label}» فارغ`);
    rows.push({ rowNumber: r, student: touch(s, schema), problems });
  }
  return { rows, mapped, unmappedHeaders: unmapped, sheetName: ws.name };
}
