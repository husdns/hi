import { AbsoluteFill, random, useCurrentFrame } from 'remotion';
import { noise2D } from '@remotion/noise';

type Kind = 'firefly' | 'dust' | 'ember';

/** Fireflies over the groves, dust in warm light, embers rising from the fire. */
export const Particles: React.FC<{ kind: Kind; count: number; seed: string }> = ({ kind, count, seed }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
      {Array.from({ length: count }, (_, i) => {
        const r = (k: string) => random(`${seed}${kind}${i}${k}`);
        let x: number, y: number, size: number, alpha: number, color: string;
        if (kind === 'firefly') {
          x = 1080 * r('x') + noise2D(`${seed}fx${i}`, frame / 90, 0) * 120;
          y = 1920 * (0.35 + r('y') * 0.55) + noise2D(`${seed}fy${i}`, frame / 90, 0) * 90;
          size = 5 + r('s') * 5;
          alpha = Math.max(0, Math.sin(frame / (14 + r('p') * 20) + r('o') * 6.28)) * 0.9;
          color = '232,255,150';
        } else if (kind === 'dust') {
          x = 1080 * r('x') + noise2D(`${seed}dx${i}`, frame / 120, 0) * 60;
          y = (((1920 * r('y') - frame * (0.3 + r('v') * 0.5)) % 1920) + 1920) % 1920;
          size = 2 + r('s') * 4;
          alpha = 0.25 + r('a') * 0.35;
          color = '255,225,170';
        } else {
          const life = 70 + r('l') * 60;
          const t = ((frame + r('o') * life) % life) / life;
          x = 1080 * (0.42 + r('x') * 0.16) + noise2D(`${seed}ex${i}`, frame / 30, 0) * 40 * t;
          y = 1920 * 0.74 - t * 700 * (0.6 + r('v') * 0.6);
          size = 3 + r('s') * 4;
          alpha = (1 - t) * 0.9;
          color = '255,160,60';
        }
        return (
          <div
            key={i}
            style={{
              position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: '50%',
              background: `rgba(${color},${alpha})`,
              boxShadow: `0 0 ${size * 3}px ${size}px rgba(${color},${alpha * 0.5})`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
