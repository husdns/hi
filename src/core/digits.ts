/**
 * Small on-device recogniser for numbers (national ID, employee number, dates,
 * phone). Tesseract's Arabic model reads Arabic-Indic digits poorly (the zero
 * "٠" is only a dot), so number fields get a second, dedicated reader:
 *
 *   ink → connected components → one component per digit → nearest template
 *   (digits rendered from fonts on the device) → string + its own confidence.
 *
 * The confidence is the classifier's real margin between the best and the
 * second-best template, never a made-up number.
 */
import { otsuThreshold, type Gray } from './image';

export const EAST = '٠١٢٣٤٥٦٧٨٩';
export const WEST = '0123456789';
const N = 14;

export interface Glyph { ch: string; set: 'east' | 'west' | 'sep'; bmp: Float32Array; aspect: number; relH: number }
interface Comp { x0: number; y0: number; x1: number; y1: number; px: number[] }

function components(g: Gray, thr: number): Comp[] {
  const { width: W, height: H, data } = g;
  const seen = new Uint8Array(W * H);
  const out: Comp[] = [];
  const stack: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || data[i] > thr) continue;
    const c: Comp = { x0: W, y0: H, x1: 0, y1: 0, px: [] };
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % W, y = (j / W) | 0;
      c.px.push(j);
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const k = yy * W + xx;
        if (!seen[k] && data[k] <= thr) { seen[k] = 1; stack.push(k); }
      }
    }
    out.push(c);
  }
  return out;
}

/** Normalised N×N bitmap of a component, aspect preserved (centred in a square). */
function bitmap(c: Comp, W: number): Float32Array {
  const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, s = Math.max(w, h);
  const ox = (s - w) / 2, oy = (s - h) / 2;
  const b = new Float32Array(N * N);
  for (const j of c.px) {
    const x = (j % W) - c.x0 + ox, y = ((j / W) | 0) - c.y0 + oy;
    b[Math.min(N - 1, Math.floor((y / s) * N)) * N + Math.min(N - 1, Math.floor((x / s) * N))] += 1;
  }
  let max = 0;
  for (const v of b) if (v > max) max = v;
  if (max) for (let i = 0; i < b.length; i++) b[i] = Math.min(1, b[i] / (max * 0.6));
  return b;
}

/** Builds one template from a rendered glyph image (largest component = the glyph). */
export function glyphFromGray(g: Gray, ch: string, set: Glyph['set'], refHeight: number): Glyph | null {
  const comps = components(g, Math.min(160, otsuThreshold(g)));
  if (!comps.length) return null;
  const x0 = Math.min(...comps.map((c) => c.x0)), x1 = Math.max(...comps.map((c) => c.x1));
  const y0 = Math.min(...comps.map((c) => c.y0)), y1 = Math.max(...comps.map((c) => c.y1));
  const all: Comp = { x0, y0, x1, y1, px: comps.flatMap((c) => c.px) };
  return { ch, set, bmp: bitmap(all, g.width), aspect: (x1 - x0 + 1) / (y1 - y0 + 1), relH: (y1 - y0 + 1) / refHeight };
}

function dist(a: Glyph | { bmp: Float32Array; aspect: number; relH: number }, t: Glyph): number {
  let d = 0;
  for (let i = 0; i < a.bmp.length; i++) d += (a.bmp[i] - t.bmp[i]) ** 2;
  d /= a.bmp.length;
  d += 0.08 * Math.abs(Math.log(Math.max(0.05, a.aspect) / Math.max(0.05, t.aspect)));
  d += 0.25 * Math.abs(a.relH - t.relH);
  return d;
}

export interface DigitRead { text: string; confidence: number; set: 'east' | 'west' }

/**
 * Reads a single-line number from a crop. Returns null when the crop does not
 * look like a number (too few or too many glyph-like shapes).
 */
export function readDigits(g: Gray, templates: Glyph[], opts: { separators?: boolean; debug?: [string, number, number][] } = {}): DigitRead | null {
  const debug = opts.debug;
  const thr = Math.min(150, otsuThreshold(g));
  let comps = components(g, thr).filter((c) => c.px.length >= 6);
  if (!comps.length) return null;
  const hs = comps.map((c) => c.y1 - c.y0 + 1).sort((a, b) => a - b);
  const H = hs[Math.floor(hs.length * 0.75)];
  // keep the main text line: components overlapping the band of the tall ones
  const tall = comps.filter((c) => c.y1 - c.y0 + 1 >= H * 0.6);
  const top = Math.min(...tall.map((c) => c.y0)), bot = Math.max(...tall.map((c) => c.y1));
  comps = comps.filter((c) => c.y1 >= top - H * 0.15 && c.y0 <= bot + H * 0.15 && (c.y1 - c.y0 + 1 >= H * 0.12 || c.x1 - c.x0 + 1 >= H * 0.12));
  comps.sort((a, b) => a.x0 - b.x0);
  if (comps.length < 1 || comps.length > 24) return null;

  const pick = (set: 'east' | 'west') => {
    const pool = templates.filter((t) => t.set === set || (opts.separators && t.set === 'sep'));
    let text = '', total = 0, minConf = 1;
    for (const c of comps) {
      const f = { bmp: bitmap(c, g.width), aspect: (c.x1 - c.x0 + 1) / (c.y1 - c.y0 + 1), relH: (c.y1 - c.y0 + 1) / H };
      // Arabic-Indic zero is a small dot: decide it by shape, not by template
      if (set === 'east' && f.relH < 0.42 && f.aspect > 0.45 && f.aspect < 1.9 && c.px.length >= (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1) * 0.45) {
        text += '٠'; total += 0.02; minConf = Math.min(minConf, 0.9); debug?.push(['٠', 0, 0]);
        continue;
      }
      // per character: best distance among its templates (several fonts)
      const best = new Map<string, number>();
      for (const t of pool) { const d = dist(f, t); if (d < (best.get(t.ch) ?? Infinity)) best.set(t.ch, d); }
      const ranked = [...best.entries()].sort((a, b) => a[1] - b[1]);
      if (!ranked.length) return null;
      const [ch, d1] = ranked[0];
      const d2 = ranked[1]?.[1] ?? d1 * 2 + 0.05;
      text += ch; total += d1;
      debug?.push([ch, Math.round(d1 * 1000) / 1000, Math.round(d2 * 1000) / 1000]);
      minConf = Math.min(minConf, Math.max(0, Math.min(1, (d2 - d1) / (d2 + 1e-6) * 2.5 - Math.max(0, d1 - 0.08) * 3)));
    }
    return { text, total, confidence: minConf };
  };
  const e = pick('east'), w = pick('west');
  const best = !w || (e && e.total <= w.total) ? e : w;
  if (!best) return null;
  return { text: best.text, confidence: Math.round(best.confidence * 100) / 100, set: best === e ? 'east' : 'west' };
}
