/**
 * Field-by-field form reading:
 *   page photo → clean-up → full-page OCR (word boxes) → form kind + template →
 *   value box per field → crop → read crop alone (PSM 7, digits-only for numbers) →
 *   validate by field type → FieldValue with confidence, evidence crop and engine.
 *
 * Everything runs on the device (Tesseract.js). Nothing is invented: a field
 * whose box is empty or unreadable stays empty and is flagged for the user.
 */
import { normalizeForMatch } from '../core/arabic';
import { checkValue, fieldType } from '../core/fieldTypes';
import { detectKind, identifyTemplate, locateByLabels, locateByTemplate, pageKeywords, type FormTemplate, type Located } from '../core/layout';
import { parseStudentText } from '../core/parser';
import type { FieldDef, RecordKind } from '../core/schema';
import { GIVEN_NAME_FIELDS, isCommonName } from '../core/names';
import { needsConfirmFor } from '../core/students';
import type { FieldValue } from '../core/types';
import { cropTo, ocrSegments, recognize, recognizeField, thumbnail, type LineMode, type OcrOutput, type PrepResult } from './ocr';

export interface FieldRead {
  key: string;
  fv?: FieldValue;
  /** why nothing usable was read */
  problem?: string;
  how: Located['how'] | 'text-scan';
  box?: Located['box'];
}

export interface PageRead {
  kind: RecordKind;
  /** the kind came from the page itself (false = user's choice / default) */
  kindDetected: boolean;
  template?: FormTemplate;
  located: Located[];
  fields: Record<string, FieldRead>;
  page: OcrOutput;
  /** printed words outside every value box: lets a saved template recognise this form again */
  keywords: string[];
  width: number;
  height: number;
}

function modeFor(f: FieldDef): LineMode {
  const t = fieldType(f);
  if (t === 'id' || t === 'year' || t === 'phone') return 'digits';
  if (t === 'date') return 'date';
  if (t === 'email' || t === 'code') return 'latin';
  return 'text';
}

export interface ReadOptions {
  kind: RecordKind | 'auto';
  schemaFor: (k: RecordKind) => FieldDef[];
  templates: FormTemplate[];
  minConfidence: number;
  onStage?: (stage: string, progress: number) => void;
}

export async function readPage(prep: PrepResult, o: ReadOptions): Promise<PageRead> {
  const { canvas, display } = prep;
  const page = { width: canvas.width, height: canvas.height };
  o.onStage?.('قراءة الصفحة كاملة', 0);
  const full = await recognize(canvas, (p, st) => o.onStage?.(st.includes('recogniz') ? 'قراءة الصفحة كاملة' : 'تحميل محرك القراءة', p * 0.5));

  const detected = o.kind === 'auto' ? detectKind(full.lines) : undefined;
  const kind: RecordKind = o.kind === 'auto' ? detected ?? 'student' : o.kind;
  const schema = o.schemaFor(kind);
  const tpl = identifyTemplate(full.lines, o.templates.filter((t) => t.kind === kind))?.template;
  const located = tpl ? locateByTemplate(tpl, full.lines, page) : locateByLabels(full.lines, schema, page);

  const fields: Record<string, FieldRead> = {};
  let n = 0;
  for (const loc of located) {
    const def = schema.find((f) => f.key === loc.key);
    if (!def) continue;
    o.onStage?.(`قراءة حقل «${def.label}»`, 0.5 + (0.5 * n++) / Math.max(1, located.length));
    const crop = thumbnail(display, loc.box);
    // reading 1: the crop alone, as one line
    // lightly processed copy first (sharpening amplifies photo noise); the sharpened one only if unsure
    let best = await recognizeField(cropTo(display, loc.box), modeFor(def));
    if (best.confidence < 0.6 && canvas !== display) {
      const alt = await recognizeField(cropTo(canvas, loc.box), modeFor(def));
      if (alt.confidence > best.confidence) best = alt;
    }
    // reading 2: the words the full-page pass found inside the box
    if (loc.words.length) {
      const pageText = loc.words.map((w) => w.text).join(' ');
      const pageConf = Math.min(...loc.words.map((w) => w.confidence));
      const same = normalizeForMatch(pageText).replace(/\s+/g, '') === normalizeForMatch(best.text).replace(/\s+/g, '');
      if (!best.text) best = { text: pageText, confidence: pageConf, engine: 'tesseract' };
      else if (!same && pageConf >= best.confidence && !best.engine.includes('digits')) best = { text: pageText, confidence: Math.min(pageConf, 0.84), engine: 'tesseract', alt: best.text };
      // two independent readings of the same box disagree: keep the other one for the user, never "good"
      else if (!same && !best.engine.includes('digits')) best = { ...best, alt: best.alt ?? pageText, confidence: Math.min(best.confidence, 0.84) };
    }
    const raw = best.text.replace(/^[\s:：.\-–_]+|[\s:：.\-–_]+$/g, '').trim();
    if (!raw) { fields[loc.key] = { key: loc.key, how: loc.how, box: loc.box, problem: 'المربع فارغ أو لم يُقرأ — أدخل القيمة يدوياً', fv: { value: '', source: 'ocr', engine: 'tesseract', crop, needsConfirm: true } }; continue; }
    const c = checkValue(def, raw);
    const fv: FieldValue = c.ok
      ? { value: c.value, raw, source: 'ocr', engine: best.engine, alt: best.alt, confidence: best.confidence > 0 ? best.confidence : undefined, crop, agreed: best.engine === 'tesseract+digits' || undefined }
      : { value: '', invalid: raw, raw, source: 'ocr', engine: best.engine, alt: best.alt, confidence: best.confidence > 0 ? best.confidence : undefined, crop };
    fv.needsConfirm = !c.ok || !!c.warn || needsConfirmFor(fv, o.minConfidence);
    // handwriting can be misread consistently: a given name outside the common-names list needs a look
    let problem = c.ok ? c.warn : c.reason;
    if (c.ok && !fv.needsConfirm && !fv.agreed && GIVEN_NAME_FIELDS.has(def.key) && !isCommonName(c.value)) {
      fv.needsConfirm = true;
      problem = 'اسم غير موجود في قائمة الأسماء الشائعة — قارنه بالصورة ثم اقبله';
    }
    fields[loc.key] = { key: loc.key, fv, how: loc.how, box: loc.box, problem };
  }

  // fall-back: "label value" text anywhere on the page for fields not located by layout
  // the full schema is used so a located label ("العنوان الوظيفي") is not re-read as a shorter one ("العنوان")
  const parsed = parseStudentText(ocrSegments(full.lines), schema, { minConfidence: o.minConfidence });
  for (const pf of Object.values(parsed.fields)) {
    if (pf.status === 'unclear' || fields[pf.key]?.fv?.value) continue;
    const fv: FieldValue = { value: pf.value, raw: pf.raw, source: 'ocr', engine: 'tesseract', confidence: pf.confidence };
    // found in the page text, not in its own box: there is no crop to compare with, so the user must confirm it
    fv.needsConfirm = true;
    fv.confidence = pf.confidence !== undefined ? Math.min(pf.confidence, 0.84) : undefined;
    fields[pf.key] = { key: pf.key, fv, how: 'text-scan', problem: 'قُرئت من نص الصفحة دون تحديد مربعها — قارنها بالاستمارة' };
  }
  o.onStage?.('اكتملت القراءة', 1);
  // never keep anything that was read as a value (names, numbers) in template keywords
  const valueWords = new Set(Object.values(fields).flatMap((f) => `${f.fv?.value ?? ''} ${f.fv?.raw ?? ''}`.split(/\s+/)).map((w) => normalizeForMatch(w)).filter(Boolean));
  const keywords = pageKeywords(full.lines, [...located.map((l) => l.box), ...Object.values(fields).map((f) => f.box).filter((b): b is NonNullable<typeof b> => !!b)]).filter((k) => !valueWords.has(k));
  return { kind, kindDetected: !!detected, template: tpl, located, fields, page: full, keywords, width: page.width, height: page.height };
}
