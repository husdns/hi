import { AbsoluteFill, random, useCurrentFrame } from 'remotion';
import type { Grade as G } from '../types';

/** Color grading per mood: blue night, warm interior, sepia memory, golden dawn, sunset. */
export const Grade: React.FC<{ grade?: G }> = ({ grade = 'night' }) => {
  const layers: Record<G, React.CSSProperties[]> = {
    night: [
      { background: 'rgba(25,45,100,0.22)', mixBlendMode: 'multiply' },
      { background: 'linear-gradient(180deg, rgba(5,10,30,0.45) 0%, rgba(5,10,30,0) 35%)' },
    ],
    'warm-interior': [{ background: 'rgba(255,160,70,0.12)', mixBlendMode: 'soft-light' }],
    flashback: [
      { background: 'rgba(200,150,80,0.18)', mixBlendMode: 'soft-light' },
      { background: 'radial-gradient(ellipse at center, rgba(255,230,190,0.08) 0%, rgba(60,35,10,0.35) 100%)' },
    ],
    dawn: [{ background: 'linear-gradient(180deg, rgba(255,215,140,0.25) 0%, rgba(255,215,140,0) 60%)', mixBlendMode: 'soft-light' }],
    sunset: [{ background: 'linear-gradient(180deg, rgba(30,20,80,0.25) 0%, rgba(255,120,60,0.15) 70%)', mixBlendMode: 'soft-light' }],
  };
  return (
    <>
      {layers[grade].map((s, i) => (
        <AbsoluteFill key={i} style={{ ...s, pointerEvents: 'none' }} />
      ))}
    </>
  );
};

export const Vignette: React.FC<{ strength: number }> = ({ strength }) => (
  <AbsoluteFill
    style={{
      pointerEvents: 'none',
      background: `radial-gradient(ellipse 75% 62% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,${strength}) 100%)`,
    }}
  />
);

/** Slow breathing darkness when the Tantal is near. */
export const DarkPulse: React.FC = () => {
  const frame = useCurrentFrame();
  const a = 0.12 + (Math.sin(frame / 20) * 0.5 + 0.5) * 0.18;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        background: `radial-gradient(ellipse 60% 50% at 50% 50%, rgba(0,0,0,0) 30%, rgba(0,0,8,${a + 0.25}) 100%)`,
        opacity: 1,
      }}
    />
  );
};

/** Radial motion streaks for the chase. */
export const SpeedLines: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen' }}>
      <svg width={1080} height={1920}>
        {Array.from({ length: 26 }, (_, i) => {
          const a = random(`sl${i}`) * Math.PI * 2;
          const t = ((frame * (0.04 + random(`slv${i}`) * 0.03) + random(`slo${i}`)) % 1);
          const r0 = 450 + t * 900;
          const r1 = r0 + 140 + random(`sll${i}`) * 160;
          return (
            <line
              key={i}
              x1={540 + Math.cos(a) * r0} y1={900 + Math.sin(a) * r0}
              x2={540 + Math.cos(a) * r1} y2={900 + Math.sin(a) * r1}
              stroke={`rgba(200,220,255,${0.18 * (1 - t)})`} strokeWidth={3} strokeLinecap="round"
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
