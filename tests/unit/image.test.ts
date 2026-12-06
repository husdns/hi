import { describe, expect, it } from 'vitest';
import { autoContrast, contentBounds, estimateSkew, otsuThreshold, type Gray } from '../../src/core/image';

function canvasWithLines(angleDeg: number): Gray {
  const w = 400, h = 300;
  const data = new Uint8ClampedArray(w * h).fill(230);
  const r = (angleDeg * Math.PI) / 180;
  for (let line = 0; line < 8; line++) {
    const y0 = 50 + line * 25;
    for (let x = 60; x < 340; x++) {
      if ((x >> 3) % 3 === 0) continue; // gaps between "words"
      for (let t = 0; t < 4; t++) {
        const xx = x, yy = Math.round(y0 + t + (x - 200) * Math.tan(r));
        if (yy >= 0 && yy < h) data[yy * w + xx] = 20;
      }
    }
  }
  return { data, width: w, height: h };
}

describe('image preprocessing', () => {
  it('finds a threshold between ink and paper', () => {
    const t = otsuThreshold(canvasWithLines(0));
    expect(t).toBeGreaterThanOrEqual(20);
    expect(t).toBeLessThan(230);
  });
  it('estimates skew', () => {
    expect(Math.abs(estimateSkew(canvasWithLines(0)))).toBeLessThanOrEqual(0.5);
    expect(estimateSkew(canvasWithLines(5))).toBeCloseTo(-5, 0);
    expect(estimateSkew(canvasWithLines(-4))).toBeCloseTo(4, 0);
  });
  it('crops to the content', () => {
    const b = contentBounds(canvasWithLines(0));
    expect(b.x).toBeGreaterThan(40);
    expect(b.x + b.w).toBeLessThan(360);
    expect(b.y).toBeGreaterThan(30);
  });
  it('stretches contrast', () => {
    const g: Gray = { data: new Uint8ClampedArray([100, 110, 120, 130, 140, 150]), width: 6, height: 1 };
    const o = autoContrast(g);
    expect(Math.min(...o.data)).toBe(0);
    expect(Math.max(...o.data)).toBe(255);
  });
});
