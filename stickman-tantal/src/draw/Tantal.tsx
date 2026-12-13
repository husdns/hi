import { useCurrentFrame } from 'remotion';
import { n1 } from './math';

type Props = {
  x: number;
  y: number; // ground
  height: number; // total height in px
  opacity?: number;
  eyes?: number; // 0..1 eye brightness
  reach?: number; // 0..1 arm raised toward +x
  bend?: number; // 0..1 bending over (head comes forward/down)
  facing?: 1 | -1;
  glitch?: number;
};

/**
 * The Tantal: an impossibly tall, thin black figure with ragged palm-fibre fringe,
 * arms hanging past its knees, long fingers, and two pale glowing eyes. Never detailed.
 */
export const Tantal: React.FC<Props> = ({ x, y, height, opacity = 1, eyes = 1, reach = 0, bend = 0, facing = 1, glitch = 0 }) => {
  const f = useCurrentFrame();
  const F = facing;
  const sway = n1('tsway', f / 70) * 2;
  const legH = height * 0.46;
  const bodyH = height * 0.4;
  const headR = height * 0.035;
  const hipY = -legH;
  const shY = hipY - bodyH;
  const bx = bend * height * 0.18 * F;
  const by = bend * height * 0.08;
  const headX = bx * 1.4;
  const headY = shY - headR * 1.6 + by * 1.6;
  const lw = Math.max(5, height * 0.012);
  const gx = glitch ? (n1('tg', f * 3) * glitch * 30) : 0;
  // ragged robe outline
  const robe: string[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const yy = hipY + height * 0.08 - (1 - t) * 0; // fringe line near the knees
    const xx = -height * 0.06 + t * height * 0.12;
    const jag = (i % 2 ? 1 : 0.4) * height * 0.05 * (1 + n1('fr' + i, f / 25) * 0.3);
    robe.push(`${(xx + bx * 0.3).toFixed(1)},${(yy + jag).toFixed(1)}`);
  }
  const armLen = height * 0.5;
  const armAngle = -0.15 + reach * 1.6; // radians from straight down toward +x
  const hand = (side: number) => {
    const a = side > 0 ? armAngle : 0.12;
    const sx = bx + side * height * 0.04;
    const ex = sx + Math.sin(a) * armLen * F * (side > 0 ? 1 : 0.4);
    const ey = shY + Math.cos(a) * armLen;
    return { sx, ex, ey };
  };
  const hr = hand(1);
  const hl = hand(-1);
  const fingers = (ex: number, ey: number, a: number) =>
    [-0.35, -0.12, 0.1, 0.32].map((o, i) => {
      const fl = height * 0.06 * (i === 0 ? 0.7 : 1);
      return `M${ex},${ey} l${(Math.sin(a + o) * fl * F).toFixed(1)},${(Math.cos(a + o) * fl).toFixed(1)}`;
    }).join(' ');
  return (
    <g transform={`translate(${x + gx},${y}) rotate(${sway})`} opacity={opacity}>
      <g stroke="#000" strokeLinecap="round" fill="none" style={{ filter: 'drop-shadow(0 0 6px rgba(120,160,255,0.35))' }}>
        {/* legs */}
        <path d={`M${bx * 0.3 - height * 0.02},${hipY} L${-height * 0.03},0`} strokeWidth={lw} />
        <path d={`M${bx * 0.3 + height * 0.02},${hipY} L${height * 0.035},0`} strokeWidth={lw} />
        {/* body / robe */}
        <path
          d={`M${bx - height * 0.035},${shY} L${bx + height * 0.035},${shY} L${robe.at(-1)} ${robe.slice().reverse().join(' L')} Z`}
          fill="#000" strokeWidth={2}
        />
        {/* arms */}
        <path d={`M${hl.sx},${shY + 6} L${hl.ex},${hl.ey}`} strokeWidth={lw * 0.8} />
        <path d={fingers(hl.ex, hl.ey, 0.1)} strokeWidth={lw * 0.45} />
        <path d={`M${hr.sx},${shY + 6} L${hr.ex},${hr.ey}`} strokeWidth={lw * 0.8} />
        <path d={fingers(hr.ex, hr.ey, armAngle)} strokeWidth={lw * 0.45} />
        {/* neck + head */}
        <path d={`M${bx},${shY} L${headX},${headY + headR}`} strokeWidth={lw * 0.9} />
        <ellipse cx={headX} cy={headY} rx={headR * 0.9} ry={headR * 1.25} fill="#000" />
        {/* hair-like fibres */}
        {Array.from({ length: 7 }, (_, i) => (
          <path key={i} d={`M${headX + (i - 3) * headR * 0.28},${headY - headR * 0.6} q${n1('h' + i, f / 30) * 6},${headR * 1.5} ${(i - 3) * 3},${headR * 3}`} strokeWidth={2.5} />
        ))}
      </g>
      {eyes > 0 && (
        <g opacity={eyes * (0.85 + n1('te', f / 8) * 0.15)}>
          {[-1, 1].map((s) => (
            <ellipse key={s} cx={headX + s * headR * 0.38 + headR * 0.12 * F} cy={headY - headR * 0.1} rx={headR * 0.32} ry={headR * (f % 110 > 104 ? 0.04 : 0.17)} fill="url(#eyeGlow)" />
          ))}
        </g>
      )}
    </g>
  );
};

/** Just the eyes, for darkness. */
export const Eyes: React.FC<{ x: number; y: number; size?: number; opacity?: number }> = ({ x, y, size = 1, opacity = 1 }) => {
  const f = useCurrentFrame();
  const blink = f % 95 > 89 ? 0.1 : 1;
  return (
    <g opacity={opacity * (0.8 + n1('e', f / 10) * 0.2)}>
      {[-1, 1].map((s) => (
        <ellipse key={s} cx={x + s * 18 * size} cy={y} rx={11 * size} ry={5 * size * blink} fill="url(#eyeGlow)" transform={`rotate(${s * -10} ${x + s * 18 * size} ${y})`} />
      ))}
    </g>
  );
};
