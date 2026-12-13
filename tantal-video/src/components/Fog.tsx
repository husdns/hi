import { AbsoluteFill, random, useCurrentFrame } from 'remotion';
import type { Grade } from '../types';

const TINT: Record<string, string> = {
  night: '160,185,225',
  'warm-interior': '230,190,150',
  flashback: '230,200,160',
  dawn: '255,240,215',
  sunset: '230,170,190',
};

/** Layered drifting fog banks, denser near the ground. */
export const Fog: React.FC<{ amount: number; grade?: Grade; seed: string }> = ({ amount, grade = 'night', seed }) => {
  const frame = useCurrentFrame();
  if (amount <= 0) return null;
  const tint = TINT[grade] ?? TINT.night;
  const banks = Array.from({ length: 9 }, (_, i) => {
    const r = (k: string) => random(`${seed}fog${i}${k}`);
    const layer = i % 3; // 0 = far/slow, 2 = near/fast
    const speed = (0.25 + layer * 0.35) * (r('d') > 0.5 ? 1 : -1);
    const w = 900 + r('w') * 900;
    const span = 1080 + w;
    const x = ((((r('x') * span + frame * speed) % span) + span) % span) - w / 2;
    const y = 1920 * (0.38 + r('y') * 0.55);
    const h = 260 + r('h') * 320;
    const a = (0.1 + layer * 0.06) * amount;
    return (
      <div
        key={i}
        style={{
          position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: '50%',
          background: `radial-gradient(ellipse at center, rgba(${tint},${a}) 0%, rgba(${tint},${a * 0.5}) 40%, rgba(${tint},0) 70%)`,
        }}
      />
    );
  });
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {/* ground haze */}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(${tint},0) 55%, rgba(${tint},${0.16 * amount}) 100%)` }} />
      {banks}
    </AbsoluteFill>
  );
};
