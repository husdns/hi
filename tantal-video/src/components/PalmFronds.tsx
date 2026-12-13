import { AbsoluteFill, random, useCurrentFrame } from 'remotion';
import { noise2D } from '@remotion/noise';

/** Procedural foreground palm-frond silhouette, drawn along +x and drooping. */
const Frond: React.FC<{ length: number; bend: number; seed: string }> = ({ length, bend, seed }) => {
  const N = 38;
  const pt = (t: number) => [t * length, bend * t * t * length] as const;
  const lines: string[] = [];
  for (let i = 2; i < N; i++) {
    const t = i / N;
    const [x, y] = pt(t);
    const [x2, y2] = pt(t + 0.01);
    const ang = Math.atan2(y2 - y, x2 - x);
    const len = 210 * (1 - t * 0.75) * (0.8 + random(`${seed}${i}`) * 0.4);
    for (const side of [-1, 1]) {
      const a = ang + side * 1.05 + 0.45; // spread + droop
      lines.push(`M${x.toFixed(1)},${y.toFixed(1)} Q${(x + Math.cos(a) * len * 0.55).toFixed(1)},${(y + Math.sin(a) * len * 0.45).toFixed(1)} ${(x + Math.cos(a + 0.25) * len).toFixed(1)},${(y + Math.sin(a + 0.25) * len).toFixed(1)}`);
    }
  }
  const spine = Array.from({ length: 21 }, (_, k) => pt(k / 20)).map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <g>
      <path d={spine} stroke="#03070f" strokeWidth={9} fill="none" strokeLinecap="round" />
      <path d={lines.join(' ')} stroke="#03070f" strokeWidth={7} fill="none" strokeLinecap="round" />
    </g>
  );
};

const FRONDS = [
  { x: -60, y: -40, rot: 18, length: 720, bend: 0.35 },
  { x: -80, y: 120, rot: 38, length: 560, bend: 0.4 },
  { x: 1140, y: -60, rot: 160, length: 760, bend: -0.35 },
  { x: 1160, y: 180, rot: 140, length: 520, bend: -0.4 },
];

/** Dark foreground fronds at the top corners swaying in the wind: depth + movement over the painting. */
export const PalmFronds: React.FC<{ seed: string }> = ({ seed }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', filter: 'blur(1.5px)' }}>
      <svg width={1080} height={1920}>
        {FRONDS.map((f, i) => {
          const sway = noise2D(`${seed}sway${i}`, frame / 45, 0) * 5 + Math.sin(frame / 22 + i) * 1.5;
          return (
            <g key={i} transform={`translate(${f.x},${f.y}) rotate(${f.rot + sway})`} opacity={0.96}>
              <Frond length={f.length} bend={f.bend} seed={`${seed}${i}`} />
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
