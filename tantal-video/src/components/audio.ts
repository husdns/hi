import type { Timeline } from '../types';

/** Returns f => 0..1, how strongly a voice line is active around frame f (for music ducking). */
export const voiceActivity = (t: Timeline) => {
  const spans = t.scenes.flatMap((s) => s.lines.map((l) => [s.from + l.from, s.from + l.from + l.durationInFrames] as const));
  const RAMP = 10;
  return (f: number) => {
    let best = 0;
    for (const [a, b] of spans) {
      if (f >= a && f <= b) return 1;
      const d = f < a ? a - f : f - b;
      if (d < RAMP) best = Math.max(best, 1 - d / RAMP);
    }
    return best;
  };
};
