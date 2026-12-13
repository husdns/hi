import { n1 } from './math';

/** Angles in degrees, 0 = hanging straight down, positive = toward the facing direction. */
export type Pose = {
  lean?: number; // torso lean
  head?: number; // head tilt
  thighL: number; shinL: number; thighR: number; shinR: number;
  armL: number; foreL: number; armR: number; foreR: number;
  hipDrop?: number; // lower the hips (bent knees)
  sitY?: number; // if set, hips sit at this height above ground (bench)
};

export type Face = 'normal' | 'wide' | 'closed' | 'happy' | 'worried' | 'angry';
export type Mouth = 'none' | 'smile' | 'grin' | 'o' | 'flat' | 'frown';
export type Outfit = 'red' | 'bw' | 'granny' | 'kid' | 'plain';

const L = { torso: 118, neck: 10, head: 30, arm: 58, fore: 56, thigh: 70, shin: 68 };

const vec = (deg: number, len: number, facing: number) => {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * len * facing, Math.cos(a) * len] as const;
};

// ---------- pose library ----------
export const poses = {
  stand: (f = 0): Pose => {
    const b = Math.sin(f / 22) * 1.5;
    return { thighL: 4, shinL: 2, thighR: -4, shinR: -2, armL: 8 + b, foreL: 4, armR: -8 - b, foreR: -4, lean: 0 };
  },
  walk: (phase: number, amp = 1): Pose => {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    return {
      lean: 4 * amp,
      thighL: 26 * s * amp, shinL: 26 * s * amp - 32 * Math.max(0, -c) * amp,
      thighR: -26 * s * amp, shinR: -26 * s * amp - 32 * Math.max(0, c) * amp,
      armL: -24 * s * amp, foreL: -24 * s * amp + 22,
      armR: 24 * s * amp, foreR: 24 * s * amp + 22,
    };
  },
  run: (phase: number): Pose => {
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    return {
      lean: 16,
      thighL: 45 * s, shinL: 45 * s - 70 * Math.max(0, -c),
      thighR: -45 * s, shinR: -45 * s - 70 * Math.max(0, c),
      armL: -50 * s, foreL: -50 * s + 70, armR: 50 * s, foreR: 50 * s + 70,
    };
  },
  handsOnHips: (f = 0): Pose => ({ ...poses.stand(f), armL: 40, foreL: -45, armR: 40, foreR: -45, thighL: 10, thighR: -10, shinL: 10, shinR: -10 }),
  point: (f = 0): Pose => ({ ...poses.stand(f), armR: 85, foreR: 92 }),
  laugh: (f: number): Pose => {
    const b = Math.abs(Math.sin(f / 3)) * 6;
    return { ...poses.stand(f), lean: -6 + b * 0.5, head: -14 + b, armL: 30, foreL: -60, armR: 30, foreR: -60 };
  },
  thumbsChest: (f: number): Pose => ({ ...poses.stand(f), armR: 40, foreR: -70, armL: 10, foreL: 10, head: -6 }),
  scared: (f: number): Pose => ({
    lean: -8, head: -4, hipDrop: 14,
    thighL: 18, shinL: -10, thighR: -18, shinR: 10,
    armL: 70 + n1('a', f / 2) * 6, foreL: 150, armR: 60 + n1('b', f / 2) * 6, foreR: 140,
  }),
  frozen: (f: number): Pose => ({ ...poses.stand(f), armL: 12 + n1('fa', f / 1.5) * 4, armR: 70, foreR: 95, head: -18 }),
  lookUp: (f: number): Pose => ({ ...poses.stand(f), head: -35, armR: 55, foreR: 80, armL: 10 + n1('lu', f / 1.6) * 5 }),
  holdPhone: (f: number): Pose => ({ ...poses.stand(f), armR: 55, foreR: 80 }),
  crouch: (f: number): Pose => ({
    lean: 30, head: 25, hipDrop: 70,
    thighL: 100, shinL: -10, thighR: 95, shinR: -12,
    armL: 60 + n1('c', f / 2) * 3, foreL: 120, armR: 55, foreR: 115,
  }),
  sit: (f = 0, benchY = 70): Pose => ({
    sitY: benchY, lean: 0,
    thighL: 90, shinL: 0, thighR: 84, shinR: -4,
    armL: 15 + Math.sin(f / 25) * 2, foreL: 40, armR: 20, foreR: 45,
  }),
  sitTalk: (f: number, benchY = 70): Pose => ({ ...poses.sit(f, benchY), armR: 45 + Math.sin(f / 5) * 15, foreR: 90 + Math.sin(f / 4) * 20 }),
  floorSit: (f = 0): Pose => ({
    sitY: 14, lean: 4 + Math.sin(f / 30) * 2,
    thighL: 84, shinL: 96, thighR: 80, shinR: 92,
    armL: 40, foreL: 75, armR: 35, foreR: 80,
  }),
  granny: (f: number): Pose => ({
    sitY: 60, lean: 18, head: 10,
    thighL: 90, shinL: 0, thighR: 86, shinR: -2,
    armL: 40, foreL: 70, armR: 50, foreR: 40 + Math.sin(f / 6) * 10,
  }),
  wag: (f: number): Pose => ({ ...poses.granny(f), armR: 95, foreR: 150 + Math.sin(f / 2.5) * 18 }),
};

/** Blend two poses (t: 0..1) */
export const mix = (a: Pose, b: Pose, t: number): Pose => {
  const out = {} as Record<string, number | undefined>;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const va = (a as Record<string, number | undefined>)[k];
    const vb = (b as Record<string, number | undefined>)[k];
    if (va === undefined) out[k] = t > 0.5 ? vb : undefined;
    else if (vb === undefined) out[k] = t > 0.5 ? undefined : va;
    else out[k] = va + (vb - va) * t;
  }
  return out as Pose;
};

type Props = {
  x: number;
  y: number; // ground
  pose: Pose;
  facing?: 1 | -1;
  scale?: number;
  color?: string;
  outfit?: Outfit;
  face?: Face;
  mouth?: Mouth;
  look?: number; // pupil offset -1..1 (toward facing)
  sweat?: boolean;
  phone?: { light: number; screen?: string } | null;
  cane?: boolean;
  opacity?: number;
  glow?: string;
  fill?: string;
};

/** A stickman built from a small skeleton (forward kinematics) so every pose stays consistent. */
export const Stickman: React.FC<Props> = ({
  x, y, pose, facing = 1, scale = 1, color = '#f4f1ea', outfit = 'plain', face = 'normal', mouth = 'none',
  look = 0, sweat = false, phone = null, cane = false, opacity = 1, glow, fill = '#0b0f18',
}) => {
  const F = facing;
  // legs first to find the hip height that keeps the lowest foot on the ground
  const legEnd = (thigh: number, shin: number) => {
    const k = vec(thigh, L.thigh, F);
    const s = vec(shin, L.shin, F);
    return { knee: k, foot: [k[0] + s[0], k[1] + s[1]] as const };
  };
  const lg = legEnd(pose.thighL, pose.shinL);
  const rg = legEnd(pose.thighR, pose.shinR);
  const hipY = pose.sitY !== undefined ? -(pose.sitY) : -Math.max(lg.foot[1], rg.foot[1]) + 0;
  const hip = [0, hipY] as const;
  const lean = pose.lean ?? 0;
  const t = vec(180 - lean, L.torso, F); // up
  const sh = [hip[0] + t[0], hip[1] + t[1]] as const;
  const nk = vec(180 - lean - (pose.head ?? 0) * 0.3, L.neck + L.head, F);
  const head = [sh[0] + nk[0], sh[1] + nk[1]] as const;
  const arm = (up: number, fo: number) => {
    const e = vec(up, L.arm, F);
    const el = [sh[0] + e[0], sh[1] + e[1]] as const;
    const h = vec(fo, L.fore, F);
    return { el, hand: [el[0] + h[0], el[1] + h[1]] as const };
  };
  const al = arm(pose.armL, pose.foreL);
  const ar = arm(pose.armR, pose.foreR);
  const P = (p: readonly [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const kneeL = [hip[0] + lg.knee[0], hip[1] + lg.knee[1]] as const;
  const footL = [hip[0] + lg.foot[0], hip[1] + lg.foot[1]] as const;
  const kneeR = [hip[0] + rg.knee[0], hip[1] + rg.knee[1]] as const;
  const footR = [hip[0] + rg.foot[0], hip[1] + rg.foot[1]] as const;
  const sw = 9;
  const headTilt = (pose.head ?? 0) * F;

  // phone flashlight
  const handR = ar.hand;
  const beamDir = Math.atan2(ar.hand[1] - ar.el[1], ar.hand[0] - ar.el[0]);

  return (
    <g transform={`translate(${x},${y}) scale(${scale})`} opacity={opacity} style={glow ? { filter: `drop-shadow(0 0 10px ${glow})` } : undefined}>
      {phone && phone.light > 0 && (
        <g transform={`translate(${P(handR)}) rotate(${(beamDir * 180) / Math.PI})`}>
          <polygon points={`0,-6 900,-260 900,260 0,6`} fill="url(#beam)" opacity={phone.light} />
        </g>
      )}
      {outfit === 'granny' && (
        <path
          d={`M${P(sh)} L${hip[0] - 62 * F},${hip[1] + 40} L${hip[0] + 80 * F},${hip[1] + 40} Z`}
          fill="#111" stroke={color} strokeWidth={5} strokeLinejoin="round"
        />
      )}
      <g stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <polyline points={`${P(hip)} ${P(kneeL)} ${P(footL)}`} />
        <polyline points={`${P(hip)} ${P(kneeR)} ${P(footR)}`} />
        <line x1={hip[0]} y1={hip[1]} x2={sh[0]} y2={sh[1]} />
        <polyline points={`${P(sh)} ${P(al.el)} ${P(al.hand)}`} />
        <polyline points={`${P(sh)} ${P(ar.el)} ${P(ar.hand)}`} />
      </g>
      {cane && <line x1={ar.hand[0]} y1={ar.hand[1] - 20} x2={ar.hand[0] + 10 * F} y2={-2} stroke="#8a6a44" strokeWidth={7} strokeLinecap="round" />}
      {phone && (
        <g transform={`translate(${P(handR)}) rotate(${(beamDir * 180) / Math.PI - 90})`}>
          <rect x={-11} y={-6} width={22} height={36} rx={4} fill="#222" stroke={color} strokeWidth={3} />
          <rect x={-8} y={-2} width={16} height={26} rx={2} fill={phone.screen ?? '#1b2a44'} />
        </g>
      )}
      {/* head */}
      <g transform={`translate(${P(head)}) rotate(${headTilt})`}>
        <Headwear outfit={outfit} color={color} F={F} layer="back" />
        <circle r={L.head} fill={fill} stroke={color} strokeWidth={sw} />
        <Headwear outfit={outfit} color={color} F={F} layer="front" />
        <FaceView face={face} mouth={mouth} F={F} look={look} color={color} />
        {sweat && <path d={`M${-26 * F},-14 q-6,10 0,14 q6,-4 0,-14`} fill="#8fd3ff" />}
      </g>
    </g>
  );
};

const Headwear: React.FC<{ outfit: Outfit; color: string; F: number; layer: 'back' | 'front' }> = ({ outfit, color, F, layer }) => {
  if (outfit === 'red' || outfit === 'bw') {
    const main = outfit === 'red' ? '#d7263d' : '#f2f2f2';
    const check = outfit === 'red' ? '#f6f1e8' : '#1a1a1a';
    if (layer === 'back') {
      // cloth hanging behind the head onto the shoulders
      return <path d={`M${-8 * F},-30 Q${-46 * F},-20 ${-52 * F},46 L${-12 * F},34 Z`} fill={main} stroke={color} strokeWidth={4} strokeLinejoin="round" />;
    }
    return (
      <g>
        <path d="M-36,-10 Q-36,-44 0,-46 Q36,-44 36,-10 Q0,-20 -36,-10 Z" fill={main} stroke={color} strokeWidth={4} strokeLinejoin="round" />
        <path d="M-24,-36 L24,-36 M-30,-24 L30,-24 M-12,-44 L-14,-14 M6,-45 L6,-16" stroke={check} strokeWidth={3} opacity={0.6} />
        <path d="M-35,-22 Q0,-34 35,-22" fill="none" stroke="#111" strokeWidth={7} strokeLinecap="round" />
      </g>
    );
  }
  if (outfit === 'granny') {
    if (layer === 'back') return <path d="M-44,10 Q-46,-50 0,-50 Q46,-50 44,10 L50,46 L-50,46 Z" fill="#141414" stroke={color} strokeWidth={4} />;
    return <path d="M-32,-12 Q-30,-42 0,-42 Q30,-42 32,-12 Q0,-26 -32,-12 Z" fill="#141414" />;
  }
  return null;
};

const FaceView: React.FC<{ face: Face; mouth: Mouth; F: number; look: number; color: string }> = ({ face, mouth, F, look, color }) => {
  const ex = 9 * F + look * 4 * F;
  const eyes = (() => {
    switch (face) {
      case 'closed':
        return <path d={`M${ex - 13},2 q5,5 10,0 M${ex + 5},2 q5,5 10,0`} stroke={color} strokeWidth={3.5} fill="none" strokeLinecap="round" />;
      case 'happy':
        return <path d={`M${ex - 13},3 q5,-7 10,0 M${ex + 5},3 q5,-7 10,0`} stroke={color} strokeWidth={3.5} fill="none" strokeLinecap="round" />;
      case 'wide':
        return (
          <g>
            <circle cx={ex - 8} cy={0} r={8} fill="#fff" />
            <circle cx={ex + 10} cy={0} r={8} fill="#fff" />
            <circle cx={ex - 8 + look * 3 * F} cy={0} r={2.6} fill="#000" />
            <circle cx={ex + 10 + look * 3 * F} cy={0} r={2.6} fill="#000" />
          </g>
        );
      default: {
        const brow = face === 'worried' ? `M${ex - 14},-12 l10,-4 M${ex + 14},-12 l-10,-4` : face === 'angry' ? `M${ex - 14},-16 l10,5 M${ex + 14},-16 l-10,5` : '';
        return (
          <g>
            <circle cx={ex - 7} cy={0} r={4} fill={color} />
            <circle cx={ex + 9} cy={0} r={4} fill={color} />
            {brow && <path d={brow} stroke={color} strokeWidth={3} strokeLinecap="round" />}
          </g>
        );
      }
    }
  })();
  const mx = 4 * F;
  const m = {
    none: null,
    smile: <path d={`M${mx - 8},13 q8,7 16,0`} stroke={color} strokeWidth={3.5} fill="none" strokeLinecap="round" />,
    grin: <path d={`M${mx - 11},11 q11,13 22,0 z`} fill={color} />,
    o: <ellipse cx={mx} cy={15} rx={5} ry={7} fill={color} />,
    flat: <path d={`M${mx - 7},15 h14`} stroke={color} strokeWidth={3.5} strokeLinecap="round" />,
    frown: <path d={`M${mx - 8},18 q8,-7 16,0`} stroke={color} strokeWidth={3.5} fill="none" strokeLinecap="round" />,
  }[mouth];
  return (
    <g>
      {eyes}
      {m}
    </g>
  );
};
