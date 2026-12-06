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

/* ------------------------------------------------------------------ */
/* Upgrade: denoise, shadow/illumination correction, paper detection   */
/* with perspective correction, region helpers.                        */
/* ------------------------------------------------------------------ */

/** 3×3 median filter (salt-and-pepper / JPEG noise) with a sorting network. */
export function medianDenoise(g: Gray): Gray {
  const { width: w, height: h, data } = g;
  const out = new Uint8ClampedArray(data);
  const p = new Array<number>(9);
  const sw = (a: number, b: number) => { if (p[a] > p[b]) { const t = p[a]; p[a] = p[b]; p[b] = t; } };
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      p[0] = data[i - w - 1]; p[1] = data[i - w]; p[2] = data[i - w + 1];
      p[3] = data[i - 1]; p[4] = data[i]; p[5] = data[i + 1];
      p[6] = data[i + w - 1]; p[7] = data[i + w]; p[8] = data[i + w + 1];
      sw(1, 2); sw(4, 5); sw(7, 8); sw(0, 1); sw(3, 4); sw(6, 7); sw(1, 2); sw(4, 5); sw(7, 8);
      sw(0, 3); sw(5, 8); sw(4, 7); sw(3, 6); sw(1, 4); sw(2, 5); sw(4, 7); sw(4, 2); sw(6, 4); sw(4, 2);
      out[i] = p[4];
    }
  }
  return { ...g, data: out };
}

/** Box blur with an integral image (O(n) whatever the radius). */
export function boxBlur(g: Gray, r: number): Gray {
  const { width: w, height: h, data } = g;
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += data[y * w + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; }
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const s = sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0];
      out[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return { ...g, data: out };
}

/**
 * Removes shadows and uneven lighting: divides each pixel by a smooth estimate of
 * the paper brightness around it (a large blur of a "max" filtered image), so the
 * paper becomes evenly white and the ink keeps its contrast.
 */
export function normalizeIllumination(g: Gray): Gray {
  const r = Math.max(8, Math.round(Math.max(g.width, g.height) / 40));
  // dilate (local max) with a small window first so ink strokes do not darken the background estimate
  const { width: w, height: h, data } = g;
  const k = Math.max(2, Math.round(r / 3));
  const tmp = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0;
    for (let dx = -k; dx <= k; dx += 2) { const xx = Math.min(w - 1, Math.max(0, x + dx)); const v = data[y * w + xx]; if (v > m) m = v; }
    tmp[y * w + x] = m;
  }
  const dil = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0;
    for (let dy = -k; dy <= k; dy += 2) { const yy = Math.min(h - 1, Math.max(0, y + dy)); const v = tmp[yy * w + x]; if (v > m) m = v; }
    dil[y * w + x] = m;
  }
  const bg = boxBlur({ data: dil, width: w, height: h }, r);
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(255, (data[i] * 245) / Math.max(24, bg.data[i]));
  return { ...g, data: out };
}

export type Pt = [number, number];
/** Quadrilateral TL, TR, BR, BL in image pixels. */
export type Quad = [Pt, Pt, Pt, Pt];

/**
 * Finds the sheet of paper in a photo: the largest bright connected region,
 * then its four extreme corners. Returns null when the paper already fills
 * the frame or nothing paper-like is found (no warp is applied then).
 */
export function findPaperQuad(g: Gray): Quad | null {
  const scale = Math.min(1, 320 / Math.max(g.width, g.height));
  const w = Math.max(2, Math.round(g.width * scale)), h = Math.max(2, Math.round(g.height * scale));
  const small = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) small[y * w + x] = g.data[Math.floor(y / scale) * g.width + Math.floor(x / scale)];
  const thr = otsuThreshold({ data: small, width: w, height: h });
  // close small gaps (text) inside the paper: the paper is the bright class after a blur
  const blurred = boxBlur({ data: small, width: w, height: h }, 2).data;
  const label = new Int32Array(w * h).fill(-1);
  let best = -1, bestSize = 0;
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (label[i] !== -1 || blurred[i] <= thr) continue;
    let size = 0;
    stack.push(i); label[i] = i;
    while (stack.length) {
      const j = stack.pop()!; size++;
      const x = j % w, y = (j / w) | 0;
      const nb = [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1];
      for (const n of nb) if (n >= 0 && label[n] === -1 && blurred[n] > thr) { label[n] = i; stack.push(n); }
    }
    if (size > bestSize) { bestSize = size; best = i; }
  }
  if (best < 0 || bestSize < w * h * 0.2) return null;
  let tl: Pt = [0, 0], tr: Pt = [0, 0], br: Pt = [0, 0], bl: Pt = [0, 0];
  let mTL = Infinity, mTR = -Infinity, mBR = -Infinity, mBL = Infinity;
  for (let i = 0; i < w * h; i++) {
    if (label[i] !== best) continue;
    const x = i % w, y = (i / w) | 0;
    if (x + y < mTL) { mTL = x + y; tl = [x, y]; }
    if (x - y > mTR) { mTR = x - y; tr = [x, y]; }
    if (x + y > mBR) { mBR = x + y; br = [x, y]; }
    if (x - y < mBL) { mBL = x - y; bl = [x, y]; }
  }
  const q: Quad = [tl, tr, br, bl].map(([x, y]) => [x / scale, y / scale]) as Quad;
  const area = Math.abs(polyArea(q));
  const full = g.width * g.height;
  // paper (nearly) fills the frame: nothing to correct
  const margin = Math.min(g.width, g.height) * 0.03;
  const touches = q.filter(([x, y]) => x < margin || y < margin || x > g.width - margin || y > g.height - margin).length;
  if (area > full * 0.92 || touches >= 3 || area < full * 0.2) return null;
  return q;
}

export function polyArea(q: Pt[]): number {
  let a = 0;
  for (let i = 0; i < q.length; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}

/** Homography that maps the unit rectangle (0..W,0..H) onto quad q. */
function homography(W: number, H: number, q: Quad): number[] {
  const src: Pt[] = [[0, 0], [W, 0], [W, H], [0, H]];
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gaussian elimination 8×8
  for (let c = 0; c < 8; c++) {
    let piv = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}

/** Perspective-corrects the quad into an upright rectangle (bilinear sampling). */
export function warpPerspective(g: Gray, q: Quad): Gray {
  const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const W = Math.round(Math.max(d(q[0], q[1]), d(q[3], q[2])));
  const H = Math.round(Math.max(d(q[0], q[3]), d(q[1], q[2])));
  const m = homography(W, H, q);
  const out = new Uint8ClampedArray(W * H);
  const { width: sw, height: sh, data } = g;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const den = m[6] * x + m[7] * y + m[8];
    const u = (m[0] * x + m[1] * y + m[2]) / den, v = (m[3] * x + m[4] * y + m[5]) / den;
    const x0 = Math.floor(u), y0 = Math.floor(v);
    if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) { out[y * W + x] = 255; continue; }
    const fx = u - x0, fy = v - y0, i = y0 * sw + x0;
    out[y * W + x] = data[i] * (1 - fx) * (1 - fy) + data[i + 1] * fx * (1 - fy) + data[i + sw] * (1 - fx) * fy + data[i + sw + 1] * fx * fy;
  }
  return { data: out, width: W, height: H };
}

/** Share of dark (ink) pixels in a region – used to tell an empty box from a filled one. */
export function inkRatio(g: Gray, r: { x: number; y: number; w: number; h: number }, thr = 128): number {
  let n = 0, ink = 0;
  for (let y = Math.max(0, Math.round(r.y)); y < Math.min(g.height, r.y + r.h); y++) for (let x = Math.max(0, Math.round(r.x)); x < Math.min(g.width, r.x + r.w); x++) { n++; if (g.data[y * g.width + x] < thr) ink++; }
  return n ? ink / n : 0;
}

/**
 * Removes horizontal rules (dotted or solid "write here" lines, table borders)
 * from a field crop: thin ink that runs across most of the width. Writing that
 * touches the line keeps its taller strokes.
 */
export function removeRules(g: Gray, thr = 150): Gray {
  const { width: W, height: H, data } = g;
  const out = new Uint8ClampedArray(data);
  const thin = Math.max(2, Math.round(H * 0.05));
  // vertical run length of ink through each pixel
  const run = new Uint16Array(W * H);
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (data[y * W + x] > thr) { y++; continue; }
      let e = y;
      while (e < H && data[e * W + x] <= thr) e++;
      for (let k = y; k < e; k++) run[k * W + x] = e - y;
      y = e;
    }
  }
  for (let y = 0; y < H; y++) {
    let n = 0, first = -1, last = -1;
    for (let x = 0; x < W; x++) if (data[y * W + x] <= thr && run[y * W + x] <= thin) { n++; if (first < 0) first = x; last = x; }
    if (n > W * 0.25 && last - first > W * 0.55) {
      for (let x = 0; x < W; x++) if (run[y * W + x] <= thin && data[y * W + x] <= thr) out[y * W + x] = 255;
    }
  }
  return { ...g, data: out };
}
