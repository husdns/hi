import { interpolate, useCurrentFrame } from 'remotion';
import { noise2D } from '@remotion/noise';
import { clamp } from './util';

/** The Tantal's pale eyes: fade in slowly, drift, and blink. Never more than eyes. */
export const Eyes: React.FC<{ x: number; y: number; size: number; appearAt: number }> = ({ x, y, size, appearAt }) => {
  const frame = useCurrentFrame();
  const show = interpolate(frame, [appearAt, appearAt + 36], [0, 1], clamp);
  if (show <= 0) return null;
  const cycle = (frame - appearAt) % 95;
  const blink = cycle > 88 ? 0.1 : 1;
  const glow = 0.75 + noise2D('eye', frame / 12, 0) * 0.25;
  const dx = noise2D('ex', frame / 40, 0) * 6;
  const dy = noise2D('ey', frame / 40, 0) * 4;
  const w = 26 * size;
  const eye = (offset: number) => (
    <div
      style={{
        position: 'absolute', left: offset, top: 0, width: w, height: w * 0.42 * blink, borderRadius: '50%',
        background: 'radial-gradient(ellipse, #f4ffe8 0%, #c9f2c0 40%, rgba(150,230,170,0) 75%)',
        boxShadow: `0 0 ${18 * size}px ${6 * size}px rgba(170,255,190,${0.35 * glow})`,
        transform: `rotate(${offset > 0 ? -8 : 8}deg)`,
      }}
    />
  );
  return (
    <div style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, transform: `translate(${dx}px, ${dy}px)`, opacity: show * glow, mixBlendMode: 'screen' }}>
      {eye(-w * 1.3)}
      {eye(w * 0.3)}
    </div>
  );
};
