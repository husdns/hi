/**
 * On-device OCR (Tesseract.js + Arabic model served from this app's own
 * /ocr folder). Images never leave the phone.
 */
import type { Worker } from 'tesseract.js';
import { autoContrast, binarize, contentBounds, estimateSkew, grayToImageData, sharpen, toGray } from '../core/image';
import type { Segment } from '../core/parser';

export interface PrepOptions {
  deskew: boolean;
  contrast: boolean;
  sharpen: boolean;
  autoCrop: boolean;
  binarize: boolean;
  /** extra manual rotation in degrees (90° steps from the UI) */
  rotate: number;
  /** manual crop as fractions of the original photo */
  crop?: { x: number; y: number; w: number; h: number };
}

export const DEFAULT_PREP: PrepOptions = { deskew: true, contrast: true, sharpen: true, autoCrop: false, binarize: false, rotate: 0 };

const MAX_SIDE = 2200;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export async function fileToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = canvas(bmp.width * k, bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

function rotateCanvas(src: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  if (!deg) return src;
  const r = (deg * Math.PI) / 180;
  const s = Math.abs(Math.sin(r)), co = Math.abs(Math.cos(r));
  const w = src.width * co + src.height * s, h = src.width * s + src.height * co;
  const c = canvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(r);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

function cropCanvas(src: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const c = canvas(w, h);
  c.getContext('2d')!.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

export interface PrepResult { canvas: HTMLCanvasElement; skew: number }

export function preprocess(src: HTMLCanvasElement, o: PrepOptions): PrepResult {
  // crop is chosen on the original photo, so it is applied before rotation
  let c = o.crop ? cropCanvas(src, o.crop.x * src.width, o.crop.y * src.height, o.crop.w * src.width, o.crop.h * src.height) : src;
  c = rotateCanvas(c, o.rotate);
  let skew = 0;
  if (o.deskew) {
    const g = toGray(c.getContext('2d')!.getImageData(0, 0, c.width, c.height));
    skew = estimateSkew(g);
    if (Math.abs(skew) >= 0.5) c = rotateCanvas(c, skew);
  }
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  let g = toGray(ctx.getImageData(0, 0, c.width, c.height));
  if (o.autoCrop && !o.crop) {
    const b = contentBounds(g);
    if (b.w < c.width || b.h < c.height) {
      c = cropCanvas(c, b.x, b.y, b.w, b.h);
      g = toGray(c.getContext('2d')!.getImageData(0, 0, c.width, c.height));
    }
  }
  if (o.contrast) g = autoContrast(g);
  if (o.sharpen) g = sharpen(g);
  if (o.binarize) g = binarize(g);
  const out = canvas(g.width, g.height);
  out.getContext('2d')!.putImageData(grayToImageData(g), 0, 0);
  return { canvas: out, skew };
}

/* ---------------- Tesseract ---------------- */

let workerP: Promise<Worker> | null = null;
let progressCb: ((p: number, status: string) => void) | null = null;

function assetBase() {
  return new URL('./ocr/', document.baseURI).href;
}

export function getOcrWorker(): Promise<Worker> {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker, OEM } = await import('tesseract.js');
      const base = assetBase();
      return createWorker('ara', OEM.LSTM_ONLY, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'core',
        langPath: base + 'lang',
        gzip: true,
        workerBlobURL: false,
        logger: (m: { progress: number; status: string }) => progressCb?.(m.progress, m.status),
      });
    })();
    workerP.catch(() => { workerP = null; });
  }
  return workerP;
}

export interface OcrWord { text: string; confidence: number }
export interface OcrLine { text: string; confidence: number; words: OcrWord[] }
export interface OcrOutput { text: string; lines: OcrLine[]; confidence: number }

export async function recognize(c: HTMLCanvasElement, onProgress?: (p: number, status: string) => void): Promise<OcrOutput> {
  progressCb = onProgress ?? null;
  const w = await getOcrWorker();
  const { data } = await w.recognize(c, {}, { text: true, blocks: true });
  progressCb = null;
  const lines: OcrLine[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    lines.push({ text: l.text.trim(), confidence: l.confidence / 100, words: l.words.map((wd) => ({ text: wd.text, confidence: wd.confidence / 100 })) });
  }
  return { text: data.text, lines, confidence: data.confidence / 100 };
}

/** Word-level segments so each field gets the confidence of its own words. */
export function ocrSegments(lines: OcrLine[]): Segment[] {
  const segs: Segment[] = [];
  for (const l of lines) {
    l.words.forEach((w, i) => segs.push({ text: w.text, confidence: Math.max(0.01, w.confidence), noStop: i < l.words.length - 1 }));
  }
  return segs;
}

/** Downloads the OCR engine + Arabic model into the offline cache. */
export async function warmOcrCache(): Promise<boolean> {
  const base = assetBase();
  const files = ['worker.min.js', 'lang/ara.traineddata.gz', 'core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'];
  const res = await Promise.all(files.map((f) => fetch(base + f).then((r) => r.ok).catch(() => false)));
  return res.every(Boolean);
}
