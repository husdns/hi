/**
 * Optional vision OCR through the user's own Cloudflare Worker (see /worker).
 * Off by default. Each batch needs explicit consent in the UI because the page
 * image leaves the device. The app never holds an Anthropic key.
 */
import { normalizeForMatch } from '../core/arabic';
import { checkValue } from '../core/fieldTypes';
import type { FieldDef, RecordKind } from '../core/schema';
import type { FieldValue } from '../core/types';
import { canvasToBlob } from './ocr';

export type VisionStatus = 'read' | 'uncertain' | 'empty' | 'illegible';
export interface VisionField { key: string; value: string; status: VisionStatus }

export const VISION_ERRORS: Record<string, string> = {
  unauthorized: 'رمز الوصول غير صحيح',
  origin_not_allowed: 'الـ Worker لا يسمح بهذا الموقع (ALLOWED_ORIGIN)',
  not_configured: 'الـ Worker غير مُعدّ (المفاتيح السرية ناقصة)',
  too_large: 'الصورة كبيرة جداً',
  refused: 'رفض النموذج قراءة هذه الصورة',
  upstream: 'خدمة الرؤية لم تستجب — حاول لاحقاً',
  network: 'تعذّر الوصول إلى الـ Worker',
};

async function toBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Downscaled JPEG (≤ 1600 px) keeps the request small for the Workers runtime. */
async function pageJpeg(src: HTMLCanvasElement): Promise<string> {
  const k = Math.min(1, 1600 / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  const blob = await canvasToBlob(c, 'image/jpeg', 0.82);
  if (!blob) throw new Error('encode');
  return toBase64(blob);
}

export async function visionRead(page: HTMLCanvasElement, kind: RecordKind, fields: FieldDef[], url: string, code: string): Promise<VisionField[]> {
  const body = {
    kind,
    fields: fields.map((f) => ({ key: f.key, label: f.label, type: f.type ?? 'name', options: f.options })),
    image: { media_type: 'image/jpeg', data: await pageJpeg(page) },
  };
  let res: Response;
  try {
    res = await fetch(url.replace(/\/+$/, '') + '/v1/read-form', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Access-Code': code }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch { throw new Error('network'); }
  const out = await res.json().catch(() => ({})) as { fields?: VisionField[]; error?: string };
  if (!res.ok) throw new Error(out.error ?? 'upstream');
  return out.fields ?? [];
}

/**
 * Merges a vision reading into the on-device one. The vision model gives no
 * confidence, so its values are never "good" on their own: only an exact
 * agreement with Tesseract marks a value as agreed. Disagreements keep both
 * readings (value + alt) and always need the user's confirmation.
 */
export function mergeVision(cur: FieldValue | undefined, v: VisionField, def: FieldDef, minConf: number): FieldValue | undefined {
  if (v.status === 'empty' || v.status === 'illegible' || !v.value) {
    if (!cur) return v.status === 'illegible' ? { value: '', source: 'ocr', engine: 'vision', needsConfirm: true, invalid: '؟ (غير مقروء)' } : undefined;
    return { ...cur, needsConfirm: true, alt: v.status === 'illegible' ? 'غير مقروء بنموذج الرؤية' : 'فارغ بحسب نموذج الرؤية' };
  }
  const c = checkValue(def, v.value);
  const val = c.ok ? c.value : '';
  const same = !!cur?.value && !!val && normalizeForMatch(cur.value) === normalizeForMatch(val);
  if (same) return { ...cur!, agreed: v.status === 'read', engine: 'tesseract+vision', needsConfirm: v.status !== 'read' || !!c.warn };
  const tessGood = !!cur?.value && (cur.confidence ?? 0) >= minConf;
  if (tessGood) return { ...cur!, alt: v.value, needsConfirm: true };
  return {
    value: val, invalid: c.ok ? undefined : v.value, raw: v.value, source: 'ocr', engine: 'vision', crop: cur?.crop,
    alt: cur?.value || cur?.invalid || undefined, needsConfirm: true,
  };
}
