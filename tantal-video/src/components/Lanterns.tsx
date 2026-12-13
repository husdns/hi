import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { flicker } from './util';

/** Warm kerosene-lantern glow pools (screen-blended) that breathe and flicker. */
export const Lanterns: React.FC<{ lanterns: [number, number, number][]; flickerAmount: number; seed: string }> = ({ lanterns, flickerAmount, seed }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ mixBlendMode: 'screen', pointerEvents: 'none' }}>
      {lanterns.map(([x, y, intensity], i) => {
        const k = flicker(frame, `${seed}l${i}`, flickerAmount);
        const r = 380 * (0.6 + intensity) * (0.94 + (k - 1) * 0.4);
        const a = Math.max(0, Math.min(1, intensity * 1.3 * k));
        return (
          <div key={i}>
            <div
              style={{
                position: 'absolute', left: `${x}%`, top: `${y}%`, width: r * 2, height: r * 2,
                transform: 'translate(-50%, -50%)', borderRadius: '50%',
                background: `radial-gradient(circle, rgba(255,196,90,${0.55 * a}) 0%, rgba(255,150,40,${0.22 * a}) 35%, rgba(255,120,20,0) 70%)`,
              }}
            />
            <div
              style={{
                position: 'absolute', left: `${x}%`, top: `${y}%`, width: 70, height: 70,
                transform: 'translate(-50%, -50%)', borderRadius: '50%',
                background: `radial-gradient(circle, rgba(255,240,190,${0.8 * a}) 0%, rgba(255,200,90,0) 70%)`,
              }}
            />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
