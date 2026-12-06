/**
 * EMIS export profiles.
 *
 * A profile says which column of an import sheet receives which field. Two kinds:
 *  - "uploaded": built from an Excel template the user uploaded (e.g. the import
 *    template EMIS gives them). We read its header row and keep the file, then
 *    write the records INTO that file, so column names, order and formatting are
 *    exactly the template's. We do not certify it is official: the user does.
 *  - "generated": an initial, editable layout made by this app from its own field
 *    list. Always labelled «قالب أولي غير معتمد» – it is NOT an EMIS format.
 */
import { loadExcel, matchHeader } from './excel';
import { fieldType, formatDate, type DateFormat } from './fieldTypes';
import type { FieldDef, RecordKind } from './schema';
import type { Student } from './types';

export interface ColumnMap {
  /** 1-based column in the sheet */
  col: number;
  header: string;
  /** schema field written in this column; null = left empty */
  fieldKey: string | null;
}

export interface ExportProfile {
  id: string;
  name: string;
  kind: RecordKind;
  source: 'uploaded' | 'generated';
  fileName?: string;
  sheetName: string;
  headerRow: number;
  columns: ColumnMap[];
  dateFormat: DateFormat;
  /** dates as text (exact characters) or as real Excel dates */
  dateAs: 'text' | 'date';
  createdAt: number;
}

export const GENERATED_LABEL = 'قالب أولي غير معتمد';

export interface TemplateSheet { name: string; headerRow: number; headers: { col: number; text: string }[] }

function cellText(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const o = v as { text?: string; richText?: { text: string }[]; result?: unknown };
    if (o.richText) return o.richText.map((r) => r.text).join('');
    if (o.text) return String(o.text);
    if (o.result != null) return String(o.result);
    return '';
  }
  return String(v);
}

/** Reads every sheet of an uploaded template and finds its header row (the first row with ≥ 2 text headers). */
export async function readTemplate(data: ArrayBuffer): Promise<TemplateSheet[]> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  const out: TemplateSheet[] = [];
  wb.eachSheet((ws) => {
    let best: TemplateSheet | undefined;
    for (let r = 1; r <= Math.min(20, Math.max(1, ws.rowCount)); r++) {
      const headers: TemplateSheet['headers'] = [];
      ws.getRow(r).eachCell({ includeEmpty: false }, (cell, col) => {
        const t = cellText(cell.value).trim();
        if (t && !/^\d+([.,]\d+)?$/.test(t)) headers.push({ col, text: t });
      });
      if (headers.length >= 2 && (!best || headers.length > best.headers.length)) best = { name: ws.name, headerRow: r, headers };
      if (best && headers.length < 2 && r > best.headerRow) break;
    }
    if (best) out.push(best);
  });
  return out;
}

/** Proposes a field for every header (exact label/alias first, then contained alias). Each field is used once. */
export function autoMap(headers: TemplateSheet['headers'], schema: FieldDef[]): ColumnMap[] {
  const used = new Set<string>();
  return headers.map((h) => {
    const f = matchHeader(h.text, schema.filter((x) => !used.has(x.key)));
    if (f) used.add(f.key);
    return { col: h.col, header: h.text, fieldKey: f?.key ?? null };
  });
}

export function generatedProfile(kind: RecordKind, schema: FieldDef[], dateFormat: DateFormat = 'yyyy-mm-dd'): ExportProfile {
  return {
    id: `generated-${kind}`,
    name: `${GENERATED_LABEL} — ${kind === 'staff' ? 'الموظفون' : 'الطلاب'}`,
    kind, source: 'generated', sheetName: kind === 'staff' ? 'الموظفون' : 'الطلاب', headerRow: 1,
    columns: [...schema].sort((a, b) => a.order - b.order).map((f, i) => ({ col: i + 1, header: f.label, fieldKey: f.key })),
    dateFormat, dateAs: 'text', createdAt: 0,
  };
}

export interface ExportIssue { level: 'bad' | 'warn'; text: string; recordId?: string }

/** Cell values (strings) for each record, in profile column order. Nothing is merged or reformatted except dates. */
export function buildRows(records: Student[], schema: FieldDef[], p: ExportProfile): string[][] {
  const defs = new Map(schema.map((f) => [f.key, f]));
  return records.map((s) => p.columns.map((c) => {
    if (!c.fieldKey) return '';
    const v = s.fields[c.fieldKey]?.value?.trim() ?? '';
    const def = defs.get(c.fieldKey);
    return def && fieldType(def) === 'date' ? formatDate(v, p.dateFormat) : v;
  }));
}

export function checkExport(records: Student[], schema: FieldDef[], p: ExportProfile): ExportIssue[] {
  const issues: ExportIssue[] = [];
  const mapped = new Set(p.columns.map((c) => c.fieldKey).filter(Boolean));
  const unmappedCols = p.columns.filter((c) => !c.fieldKey);
  if (unmappedCols.length) issues.push({ level: 'warn', text: `${unmappedCols.length} عمود بلا حقل وسيبقى فارغاً: ${unmappedCols.slice(0, 6).map((c) => c.header).join('، ')}${unmappedCols.length > 6 ? '…' : ''}` });
  const missingReq = schema.filter((f) => f.required && !mapped.has(f.key));
  if (missingReq.length) issues.push({ level: 'warn', text: `حقول إلزامية غير موجودة في القالب: ${missingReq.map((f) => f.label).join('، ')}` });
  const dupCols = p.columns.filter((c, i) => c.fieldKey && p.columns.findIndex((x) => x.fieldKey === c.fieldKey) !== i);
  if (dupCols.length) issues.push({ level: 'bad', text: `الحقل نفسه مربوط بأكثر من عمود: ${dupCols.map((c) => c.header).join('، ')}` });
  const drafts = records.filter((r) => r.reviewStatus !== 'reviewed');
  if (drafts.length) issues.push({ level: 'warn', text: `${drafts.length} سجل غير مُراجَع ضمن التصدير` });
  const mixed = records.filter((r) => (r.kind ?? 'student') !== p.kind);
  if (mixed.length) issues.push({ level: 'bad', text: 'لا يمكن خلط الطلاب والموظفين في ملف واحد' });
  for (const r of records) {
    const bad = Object.entries(r.fields).filter(([k, v]) => mapped.has(k) && (v.invalid || v.needsConfirm));
    if (bad.length) issues.push({ level: 'warn', text: `سجل فيه قيم غير مؤكدة (${bad.length})`, recordId: r.id });
  }
  return issues;
}

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function excelDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}

const NUMFMT: Record<DateFormat, string> = { 'yyyy-mm-dd': 'yyyy-mm-dd', 'dd/mm/yyyy': 'dd/mm/yyyy', 'mm/dd/yyyy': 'mm/dd/yyyy', 'yyyy/mm/dd': 'yyyy/mm/dd' };

/**
 * XLSX. With an uploaded template the records are written into a copy of that
 * workbook below its header row; everything else in the file is kept.
 * Every value is written as text (format "@") so leading zeros survive,
 * except dates when the profile asks for real Excel dates.
 */
export async function exportXlsx(records: Student[], schema: FieldDef[], p: ExportProfile, template?: ArrayBuffer): Promise<Blob> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  let ws;
  if (template) {
    await wb.xlsx.load(template.slice(0));
    ws = wb.getWorksheet(p.sheetName) ?? wb.worksheets[0];
    if (!ws) throw new Error('NO_SHEET');
    if (ws.rowCount > p.headerRow) ws.spliceRows(p.headerRow + 1, ws.rowCount - p.headerRow);
  } else {
    wb.creator = 'EMIS Epic Voice Assistant';
    ws = wb.addWorksheet(p.sheetName, { views: [{ rightToLeft: true, state: 'frozen', ySplit: p.headerRow }] });
    const head = ws.getRow(p.headerRow);
    p.columns.forEach((c) => { head.getCell(c.col).value = c.header; ws!.getColumn(c.col).width = Math.max(14, c.header.length + 4); });
    head.font = { bold: true };
  }
  const defs = new Map(schema.map((f) => [f.key, f]));
  const rows = buildRows(records, schema, p);
  rows.forEach((vals, i) => {
    const row = ws!.getRow(p.headerRow + 1 + i);
    p.columns.forEach((c, j) => {
      const cell = row.getCell(c.col);
      const def = c.fieldKey ? defs.get(c.fieldKey) : undefined;
      const raw = c.fieldKey ? records[i].fields[c.fieldKey]?.value?.trim() ?? '' : '';
      if (def && fieldType(def) === 'date' && p.dateAs === 'date' && excelDate(raw)) {
        cell.value = excelDate(raw);
        cell.numFmt = NUMFMT[p.dateFormat];
      } else {
        cell.numFmt = '@';
        cell.value = vals[j];
      }
    });
    row.commit();
  });
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: XLSX_TYPE });
}

/** CSV, UTF-8 with BOM (so Excel shows Arabic correctly), CRLF, every field quoted. */
export function exportCsv(records: Student[], schema: FieldDef[], p: ExportProfile): Blob {
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [p.columns.map((c) => q(c.header)).join(','), ...buildRows(records, schema, p).map((r) => r.map(q).join(','))];
  return new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
}

/** ZIP of XLSX files: one per record, or chunks of N records. */
export async function exportZip(records: Student[], schema: FieldDef[], p: ExportProfile, opts: { perFile: number; template?: ArrayBuffer; baseName: string }): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const per = Math.max(1, opts.perFile);
  const width = String(Math.ceil(records.length / per)).length;
  for (let i = 0; i < records.length; i += per) {
    const part = records.slice(i, i + per);
    const blob = await exportXlsx(part, schema, p, opts.template);
    zip.file(`${opts.baseName}-${String(i / per + 1).padStart(width, '0')}.xlsx`, await blob.arrayBuffer());
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'DEFLATE' });
}
