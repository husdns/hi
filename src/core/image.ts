/** Pixel-level image clean-up for OCR. Pure functions on grayscale buffers (testable without a DOM). */

export interface Gray { data: Uint8ClampedArray; width: number; height: number }

export function toGray(img: ImageData): Gray {
  const { data, width, height } = img;
  const g = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) g[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  return { data: g, width, height };
}

export function grayToImageData(g: Gray): ImageData {
  const out = new ImageData(g.width, g.height);
  for (let j = 0, i = 0; j < g.data.length; j++, i += 4) {
    out.data[i] = out.data[i + 1] = out.data[i + 2] = g.data[j];
    out.data[i + 3] = 255;
  }
  return out;
}

/** Histogram stretch between the 1st and 99th percentile. */
export function autoContrast(g: Gray): Gray {
  const hist = new Uint32Array(256);
  for (const v of g.data) hist[v]++;
  const n = g.data.length;
  let lo = 0, hi = 255, acc = 0;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.01) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.01) { hi = i; break; } }
  if (hi - lo < 10) return g;
  const out = new Uint8ClampedArray(n);
  const k = 255 / (hi - lo);
  for (let i = 0; i < n; i++) out[i] = (g.data[i] - lo) * k;
  return { ...g, data: out };
}

/** Unsharp mask (3x3) to crisp up soft phone photos. */
export function sharpen(g: Gray, amount = 0.6): Gray {
  const { width: w, height: h, data } = g;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { out[i] = data[i]; continue; }
      const blur = (data[i - w - 1] + data[i - w] + data[i - w + 1] + data[i - 1] + data[i] + data[i + 1] + data[i + w - 1] + data[i + w] + data[i + w + 1]) / 9;
      out[i] = data[i] + amount * (data[i] - blur);
    }
  }
  return { ...g, data: out };
}

export function otsuThreshold(g: Gray): number {
  const hist = new Float64Array(256);
  for (const v of g.data) hist[v]++;
  const total = g.data.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

export function binarize(g: Gray): Gray {
  const t = otsuThreshold(g);
  const out = new Uint8ClampedArray(g.data.length);
  for (let i = 0; i < out.length; i++) out[i] = g.data[i] > t ? 255 : 0;
  return { ...g, data: out };
}

/**
 * Returns the canvas rotation (degrees, canvas convention) that levels the text, found with a projection
 * profile search: text lines give the sharpest horizontal profile when level.
 */
export function estimateSkew(g: Gray, maxAngle = 12, step = 0.5): number {
  const scale = Math.min(1, 700 / g.width);
  const w = Math.max(1, Math.round(g.width * scale));
  const h = Math.max(1, Math.round(g.height * scale));
  const thr = otsuThreshold(g);
  const pts: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = g.data[Math.floor(y / scale) * g.width + Math.floor(x / scale)];
      if (v <= thr) pts.push([x - w / 2, y - h / 2]);
    }
  }
  if (pts.length < 50) return 0;
  const sample = pts.length > 40000 ? pts.filter((_, i) => i % Math.ceil(pts.length / 40000) === 0) : pts;
  const diag = Math.ceil(Math.hypot(w, h));
  let bestA = 0, bestScore = -1;
  for (let a = -maxAngle; a <= maxAngle + 1e-9; a += step) {
    const r = (a * Math.PI) / 180, s = Math.sin(r), c = Math.cos(r);
    const bins = new Float64Array(diag * 2);
    for (const [x, y] of sample) bins[Math.round(y * c - x * s) + diag]++;
    let score = 0;
    for (let i = 1; i < bins.length; i++) score += (bins[i] - bins[i - 1]) ** 2;
    if (score > bestScore) { bestScore = score; bestA = a; }
  }
  return -bestA;
}

/** Bounding box of the ink (dark pixels), with a margin – used for auto-crop. */
export function contentBounds(g: Gray, margin = 0.02): { x: number; y: number; w: number; h: number } {
  const thr = otsuThreshold(g);
  const { width: w, height: h, data } = g;
  const rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[y * w + x] <= thr) { rows[y]++; cols[x]++; }
  const minRow = Math.max(2, w * 0.003), minCol = Math.max(2, h * 0.003);
  let y0 = 0, y1 = h - 1, x0 = 0, x1 = w - 1;
  while (y0 < h && rows[y0] < minRow) y0++;
  while (y1 > y0 && rows[y1] < minRow) y1--;
  while (x0 < w && cols[x0] < minCol) x0++;
  while (x1 > x0 && cols[x1] < minCol) x1--;
  if (y0 >= y1 || x0 >= x1) return { x: 0, y: 0, w, h };
  const mx = Math.round(w * margin), my = Math.round(h * margin);
  const x = Math.max(0, x0 - mx), y = Math.max(0, y0 - my);
  return { x, y, w: Math.min(w, x1 + mx) - x, h: Math.min(h, y1 + my) - y };
}
