/**
 * On-device OCR (Tesseract.js + Arabic model served from this app's own
 * /ocr folder). Images never leave the phone.
 */
import { normalizeForMatch } from '../core/arabic';
import type { Worker } from 'tesseract.js';
import { autoContrast, binarize, contentBounds, otsuThreshold, removeRules, estimateSkew, findPaperQuad, grayToImageData, medianDenoise, normalizeIllumination, sharpen, toGray, warpPerspective } from '../core/image';
import { EAST, glyphFromGray, readDigits, WEST, type Glyph } from '../core/digits';
import type { Box } from '../core/layout';
import type { Segment } from '../core/parser';

export interface PrepOptions {
  deskew: boolean;
  contrast: boolean;
  sharpen: boolean;
  autoCrop: boolean;
  binarize: boolean;
  /** find the sheet in the photo and correct the perspective */
  paper: boolean;
  /** remove shadows / uneven light */
  shadows: boolean;
  /** 3×3 median noise filter */
  denoise: boolean;
  /** extra manual rotation in degrees (90° steps from the UI) */
  rotate: number;
  /** manual crop as fractions of the original photo */
  crop?: { x: number; y: number; w: number; h: number };
}

export const DEFAULT_PREP: PrepOptions = { deskew: true, contrast: true, sharpen: true, autoCrop: false, binarize: false, paper: true, shadows: true, denoise: true, rotate: 0 };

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

export interface PrepResult {
  /** image given to the OCR engine */
  canvas: HTMLCanvasElement;
  /** same geometry, lighter processing: used for the evidence thumbnails shown to the user */
  display: HTMLCanvasElement;
  skew: number;
  /** the paper was found and perspective-corrected */
  warped: boolean;
}

function grayCanvas(g: ReturnType<typeof toGray>) {
  const c = canvas(g.width, g.height);
  c.getContext('2d')!.putImageData(grayToImageData(g), 0, 0);
  return c;
}

export function preprocess(src: HTMLCanvasElement, o: PrepOptions): PrepResult {
  // crop is chosen on the original photo, so it is applied before rotation
  let c = o.crop ? cropCanvas(src, o.crop.x * src.width, o.crop.y * src.height, o.crop.w * src.width, o.crop.h * src.height) : src;
  c = rotateCanvas(c, o.rotate);
  let warped = false;
  if (o.paper && !o.crop) {
    const g0 = toGray(c.getContext('2d')!.getImageData(0, 0, c.width, c.height));
    const q = findPaperQuad(g0);
    if (q) { c = grayCanvas(warpPerspective(g0, q)); warped = true; }
  }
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
  if (o.shadows) g = normalizeIllumination(g);
  if (o.denoise) g = medianDenoise(g);
  if (o.contrast) g = autoContrast(g);
  const display = grayCanvas(g);
  if (o.sharpen) g = sharpen(g);
  if (o.binarize) g = binarize(g);
  return { canvas: grayCanvas(g), display, skew, warped };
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

export interface OcrWord { text: string; confidence: number; bbox: Box }
export interface OcrLine { text: string; confidence: number; words: OcrWord[]; bbox: Box }

type TBox = { x0: number; y0: number; x1: number; y1: number };
const box = (b: TBox): Box => ({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 });
export interface OcrOutput { text: string; lines: OcrLine[]; confidence: number }

export async function recognize(c: HTMLCanvasElement, onProgress?: (p: number, status: string) => void): Promise<OcrOutput> {
  progressCb = onProgress ?? null;
  const w = await getOcrWorker();
  const { data } = await w.recognize(c, {}, { text: true, blocks: true });
  progressCb = null;
  const lines: OcrLine[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    lines.push({ text: l.text.trim(), confidence: l.confidence / 100, bbox: box(l.bbox), words: l.words.map((wd) => ({ text: wd.text, confidence: wd.confidence / 100, bbox: box(wd.bbox) })) });
  }
  return { text: data.text, lines, confidence: data.confidence / 100 };
}

const DIGITS = '0123456789٠١٢٣٤٥٦٧٨٩';
export type LineMode = 'text' | 'digits' | 'date' | 'latin';
const WHITELIST: Record<LineMode, string> = { text: '', digits: DIGITS + ' ', date: DIGITS + '/-. ', latin: '' };

/**
 * Reads one cropped field as a single text line (Tesseract PSM 7), optionally
 * restricted to digits. Small crops are upscaled first: Tesseract works best
 * with ~30–40 px tall glyphs. Returns the engine's own confidence (0..1).
 */
/** text readings at or above this are re-read once at another scale */
const STABLE_CHECK_FROM = 0.75;
/** confidence ceiling for a reading that changed between scales (below the "good" threshold) */
const UNSTABLE_CAP = 0.7;
const norm = (t: string) => normalizeForMatch(t).replace(/\s+/g, '');

export async function recognizeField(src0: HTMLCanvasElement, mode: LineMode = 'text'): Promise<FieldReading> {
  const w = await getOcrWorker();
  let c = src0;
  // tighten to the ink, then scale so the writing is ~56 px tall (Tesseract's sweet spot)
  const g = removeRules(toGray(c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height)));
  c = grayCanvas(g);
  const ink = inkBounds(g);
  if (!ink) return { text: '', confidence: 0, engine: 'tesseract' };
  const m = Math.round(ink.h * 0.18) + 2;
  const x = Math.max(0, ink.x - m), y = Math.max(0, ink.y - m);
  const tight = cropCanvas(c, x, y, Math.min(c.width - x, ink.w + 2 * m), Math.min(c.height - y, ink.h + 2 * m));
  const read = async (height: number): Promise<FieldReading> => {
    const k = Math.max(0.5, Math.min(4, height / Math.max(1, ink.h)));
    const src = canvas(tight.width * k, tight.height * k);
    const sctx = src.getContext('2d')!;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(tight, 0, 0, src.width, src.height);
    // white border: glyphs touching the edge are often dropped
    const pad = canvas(src.width + 24, src.height + 24);
    const pctx = pad.getContext('2d')!;
    pctx.fillStyle = '#fff'; pctx.fillRect(0, 0, pad.width, pad.height);
    pctx.drawImage(src, 12, 12);
    const { data } = await w.recognize(pad, {}, { text: true, blocks: true });
    return { text: joinWords(data), confidence: data.confidence / 100, engine: 'tesseract' };
  };
  await w.setParameters({ tessedit_pageseg_mode: '7' as never, tessedit_char_whitelist: WHITELIST[mode] });
  let tess: FieldReading;
  try {
    tess = await read(56);
    // stability check: a confident text reading must survive a second reading at another scale.
    // Printed text does; misread handwriting usually does not. Disagreement is never "good".
    if (mode === 'text' && tess.text && tess.confidence >= STABLE_CHECK_FROM) {
      const again = await read(40);
      if (norm(again.text) !== norm(tess.text)) tess = { ...tess, confidence: Math.min(tess.confidence, UNSTABLE_CAP), alt: again.text || undefined };
    }
  } finally {
    await w.setParameters({ tessedit_pageseg_mode: '6' as never, tessedit_char_whitelist: '' });
  }
  if (mode !== 'digits' && mode !== 'date') return tess;
  // numbers: second opinion from the on-device digit reader
  const dg = readDigits(toGray(tight.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, tight.width, tight.height)), await digitTemplates(), { separators: mode === 'date' });
  if (dg && dg.text.replace(/[/-]/g, '').length >= 2 && dg.confidence >= Math.min(0.5, tess.confidence + 0.05)) {
    const t = dg.text.replace(/[٠-٩]/g, (d) => String(EAST.indexOf(d)));
    const same = t.replace(/\D/g, '') === tess.text.replace(/[٠-٩]/g, (d) => String(EAST.indexOf(d))).replace(/\D/g, '');
    return { text: dg.text, confidence: dg.confidence, engine: same ? 'tesseract+digits' : 'digits', alt: same ? undefined : tess.text || undefined };
  }
  return { ...tess, alt: dg?.text };
}

export interface FieldReading { text: string; confidence: number; engine: string; alt?: string }

type TData = { text: string; blocks?: { paragraphs: { lines: { bbox: { y0: number; y1: number }; words: { text: string; bbox: { x0: number; x1: number } }[] }[] }[] }[] | null };

/**
 * Tesseract often splits an Arabic word after a non-connecting letter
 * ("السا عدي"). Words whose gap is much narrower than a real space are joined;
 * genuine spaces ("عبد الله") are wider and kept.
 */
function joinWords(data: TData): string {
  const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  if (!lines.length) return data.text.replace(/\s+/g, ' ').trim();
  return lines.map((l) => {
    const h = Math.max(1, l.bbox.y1 - l.bbox.y0);
    // words come right-to-left for Arabic: gap = previous word's left edge − this word's right edge
    const ws = [...l.words].sort((a, b) => b.bbox.x1 - a.bbox.x1);
    let out = '';
    ws.forEach((w, i) => {
      if (i === 0) { out = w.text; return; }
      const gap = ws[i - 1].bbox.x0 - w.bbox.x1;
      const prevEnd = ws[i - 1].text.slice(-1);
      const glue = gap < h * 0.22 && /[اأإآدذرزوؤةى]/.test(prevEnd) && /^\p{Script=Arabic}/u.test(w.text);
      out += (glue ? '' : ' ') + w.text;
    });
    return out;
  }).join(' ').replace(/\s+/g, ' ').trim();
}

let templatesP: Promise<Glyph[]> | null = null;
/** Digit templates rendered on this device from a few fonts (built once, kept in memory). */
export function digitTemplates(): Promise<Glyph[]> {
  if (!templatesP) templatesP = (async () => {
    const fonts = ['IBM Plex Sans Arabic', 'sans-serif', 'serif', 'monospace'];
    try { await document.fonts.load('64px "IBM Plex Sans Arabic"', '٠١٢٣٤٥٦٧٨٩'); } catch { /* use what is there */ }
    const out: Glyph[] = [];
    const c = canvas(96, 96);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    for (const font of fonts) {
      ctx.font = `64px ${font.includes(' ') ? `"${font}"` : font}`;
      const ref = (s: string) => { const m = ctx.measureText(s); return m.actualBoundingBoxAscent + m.actualBoundingBoxDescent; };
      const refE = ref('٨٩٧'), refW = ref('0123456789');
      for (const [chars, set, refH] of [[EAST, 'east', refE], [WEST, 'west', refW], ['/-', 'sep', refW]] as const) {
        for (const ch of chars) {
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 96, 96);
          ctx.fillStyle = '#000'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
          ctx.fillText(ch, 48, 50);
          const gl = glyphFromGray(toGray(ctx.getImageData(0, 0, 96, 96)), ch, set, refH);
          if (gl) out.push(gl);
        }
      }
    }
    return out;
  })();
  return templatesP;
}

/** Bounding box of the ink in a field crop, ignoring specks and stray strokes cut at the edges. */
function inkBounds(g: ReturnType<typeof toGray>): { x: number; y: number; w: number; h: number } | null {
  const { width: W, height: H, data } = g;
  const thr = Math.min(150, otsuThreshold(g));
  const rows = new Uint32Array(H), cols = new Uint32Array(W);
  let total = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[y * W + x] <= thr) { rows[y]++; cols[x]++; total++; }
  if (total < 25) return null;
  // the densest band of rows holds the writing; stop at long blank gaps above/below it
  let peak = 0;
  for (let y = 1; y < H; y++) if (rows[y] > rows[peak]) peak = y;
  const gap = Math.max(3, Math.round(H * 0.06));
  let y0 = peak, y1 = peak, blank = 0;
  for (let y = peak; y >= 0; y--) { if (rows[y] === 0) { if (++blank > gap) break; } else { blank = 0; y0 = y; } }
  blank = 0;
  for (let y = peak; y < H; y++) { if (rows[y] === 0) { if (++blank > gap) break; } else { blank = 0; y1 = y; } }
  const c2 = new Uint32Array(W);
  for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) if (data[y * W + x] <= thr) c2[x]++;
  // RTL: the value starts next to the label (right edge) – take the first cluster of writing
  // from the right and stop at a wide blank gap, so far-away specks are not included
  const minCol = 2, maxGap = Math.max(12, Math.round((y1 - y0 + 1) * 1.6));
  const bandH = y1 - y0 + 1;
  let x1 = W - 1, x0 = W - 1;
  // skip specks / leftover dots: a cluster counts only if it is wide or inky enough to be writing
  while (x1 > 0) {
    while (x1 > 0 && c2[x1] < minCol) x1--;
    let e = x1, inkSum = 0, gapRun = 0;
    for (let x = x1; x >= 0; x--) {
      if (c2[x] >= minCol) { e = x; gapRun = 0; inkSum += c2[x]; } else if (++gapRun > Math.max(4, bandH * 0.35)) break;
    }
    if (x1 - e + 1 >= bandH * 0.5 || inkSum >= bandH * bandH * 0.12) break;
    x1 = e - 1;
  }
  if (x1 <= 0) return null;
  let gapRun = 0;
  for (let x = x1; x >= 0; x--) {
    if (c2[x] >= minCol) { x0 = x; gapRun = 0; } else if (++gapRun > maxGap) break;
  }
  if (x1 - x0 < 3 || y1 - y0 < 4) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

export function cropTo(src: HTMLCanvasElement, b: Box): HTMLCanvasElement {
  return cropCanvas(src, b.x, b.y, b.w, b.h);
}

/** Small JPEG of a region for the review screen (kept only on this device). */
export function thumbnail(src: HTMLCanvasElement, b: Box, maxW = 480): string {
  const k = Math.min(1, maxW / Math.max(1, b.w));
  const c = canvas(b.w * k, b.h * k);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/jpeg', q = 0.85): Promise<Blob | null> {
  return new Promise((r) => c.toBlob(r, type, q));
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
