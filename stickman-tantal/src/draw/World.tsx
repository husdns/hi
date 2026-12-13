import { AbsoluteFill, random, useCurrentFrame } from 'remotion';
import { n1 } from './math';

export const W = 1080;
export const H = 1920;

/** Shared SVG gradients/filters. Render once inside every <svg>. */
export const Defs: React.FC = () => (
  <defs>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#fffbe6" stopOpacity="0.85" />
      <stop offset="0.5" stopColor="#fff4c2" stopOpacity="0.25" />
      <stop offset="1" stopColor="#fff4c2" stopOpacity="0" />
    </linearGradient>
    <radialGradient id="moonGlow">
      <stop offset="0" stopColor="#dfe8ff" stopOpacity="0.55" />
      <stop offset="1" stopColor="#dfe8ff" stopOpacity="0" />
    </radialGradient>
    <radialGradient id="warm">
      <stop offset="0" stopColor="#ffc35a" stopOpacity="0.75" />
      <stop offset="1" stopColor="#ff8a1e" stopOpacity="0" />
    </radialGradient>
    <radialGradient id="eyeGlow">
      <stop offset="0" stopColor="#ffffff" />
      <stop offset="0.35" stopColor="#e6fff0" />
      <stop offset="1" stopColor="#9effc4" stopOpacity="0" />
    </radialGradient>
    <filter id="blur6"><feGaussianBlur stdDeviation="6" /></filter>
    <filter id="blur2"><feGaussianBlur stdDeviation="2" /></filter>
  </defs>
);

export const SKIES = {
  night: ['#050a1c', '#0d1a3d', '#1a2c5c'],
  deep: ['#010205', '#03060f', '#070c1c'],
  cafe: ['#120a1c', '#2a1630', '#4a2a2c'],
  dawn: ['#3b4a8a', '#e0897a', '#ffd39a'],
  sepia: ['#2a1a0e', '#4d3219', '#6e4a24'],
};

export const Sky: React.FC<{ kind?: keyof typeof SKIES }> = ({ kind = 'night' }) => {
  const [a, b, c] = SKIES[kind];
  return (
    <>
      <linearGradient id={`sky-${kind}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={0} y2={H}>
        <stop offset="0" stopColor={a} />
        <stop offset="0.6" stopColor={b} />
        <stop offset="1" stopColor={c} />
      </linearGradient>
      <rect x={-800} y={-1600} width={W + 1600} height={H + 3200} fill={`url(#sky-${kind})`} />
    </>
  );
};

export const Stars: React.FC<{ count?: number; opacity?: number }> = ({ count = 70, opacity = 1 }) => {
  const f = useCurrentFrame();
  return (
    <g opacity={opacity}>
      {Array.from({ length: count }, (_, i) => {
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(f / (20 + random(`st${i}`) * 40) + i));
        return <circle key={i} cx={random(`sx${i}`) * W} cy={random(`sy${i}`) * H * 0.55} r={1 + random(`sr${i}`) * 2.2} fill="#fff" opacity={tw * 0.8} />;
      })}
    </g>
  );
};

export const Moon: React.FC<{ x?: number; y?: number; r?: number }> = ({ x = 790, y = 330, r = 70 }) => (
  <g>
    <circle cx={x} cy={y} r={r * 4} fill="url(#moonGlow)" />
    <circle cx={x} cy={y} r={r} fill="#eef2ff" />
    <circle cx={x + r * 0.42} cy={y - r * 0.12} r={r * 0.92} fill="#0d1a3d" opacity={0.92} />
  </g>
);

/** Silhouette date palm: curved trunk with ring marks and a crown of drooping fronds. */
export const Palm: React.FC<{ x: number; y: number; h: number; color: string; lean?: number; seed?: string; sway?: number }> = ({ x, y, h, color, lean = 0, seed = 'p', sway = 1 }) => {
  const f = useCurrentFrame();
  const wind = (n1(seed + 'w', f / 60) * 4 + Math.sin(f / 30 + x) * 1.5) * sway;
  const topX = x + lean * h * 0.18;
  const topY = y - h;
  const cx = x + lean * h * 0.05;
  const cy = y - h * 0.5;
  const w = Math.max(8, h * 0.045);
  const fronds = 11;
  return (
    <g>
      <path d={`M${x - w},${y} Q${cx - w * 0.7},${cy} ${topX - w * 0.5},${topY} L${topX + w * 0.5},${topY} Q${cx + w * 0.7},${cy} ${x + w},${y} Z`} fill={color} />
      <g transform={`translate(${topX},${topY}) rotate(${wind})`}>
        {Array.from({ length: fronds }, (_, i) => {
          const ang = -170 + (i / (fronds - 1)) * 160 + n1(seed + i, f / 50) * 4 * sway;
          const len = h * (0.32 + random(seed + 'l' + i) * 0.12);
          const a = (ang * Math.PI) / 180;
          const ex = Math.cos(a) * len;
          const ey = Math.sin(a) * len + len * 0.55; // droop
          const mx = Math.cos(a) * len * 0.55;
          const my = Math.sin(a) * len * 0.55 - len * 0.05;
          const leaf = [];
          for (let k = 1; k < 12; k++) {
            const t = k / 12;
            const px = 2 * (1 - t) * t * mx + t * t * ex;
            const py = 2 * (1 - t) * t * my + t * t * ey;
            const ll = len * 0.22 * (1 - t * 0.6);
            leaf.push(`M${px.toFixed(1)},${py.toFixed(1)} l${(-ll * 0.25).toFixed(1)},${ll.toFixed(1)} M${px.toFixed(1)},${py.toFixed(1)} l${(ll * 0.25).toFixed(1)},${ll.toFixed(1)}`);
          }
          return (
            <g key={i}>
              <path d={`M0,0 Q${mx},${my} ${ex},${ey}`} stroke={color} strokeWidth={Math.max(3, h * 0.012)} fill="none" strokeLinecap="round" />
              <path d={leaf.join(' ')} stroke={color} strokeWidth={Math.max(2, h * 0.007)} strokeLinecap="round" />
            </g>
          );
        })}
      </g>
    </g>
  );
};

/** A row of palms that scrolls with the camera (parallax). */
export const PalmRow: React.FC<{ y: number; h: number; color: string; gap: number; scroll?: number; seed: string; count?: number; jitter?: number }> = ({ y, h, color, gap, scroll = 0, seed, count = 8, jitter = 0.4 }) => {
  const span = gap * count;
  return (
    <g>
      {Array.from({ length: count }, (_, i) => {
        let x = i * gap + random(seed + i) * gap * jitter - scroll;
        x = ((x % span) + span) % span - gap;
        const hh = h * (0.8 + random(seed + 'h' + i) * 0.4);
        return <Palm key={i} x={x} y={y} h={hh} color={color} lean={random(seed + 'L' + i) - 0.5} seed={seed + i} />;
      })}
    </g>
  );
};

export const Ground: React.FC<{ y: number; color: string; path?: string }> = ({ y, color, path }) => (
  <g>
    <rect x={-800} y={y} width={W + 1600} height={H - y + 1600} fill={color} />
    {path && <path d={`M0,${y + 40} Q540,${y + 10} 1080,${y + 40} L1080,${y + 120} Q540,${y + 80} 0,${y + 120} Z`} fill={path} opacity={0.5} />}
  </g>
);

/** Drifting fog banks (HTML layer, above the SVG). */
export const Fog: React.FC<{ amount?: number; tint?: string; top?: number }> = ({ amount = 0.6, tint = '150,175,225', top = 0.45 }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {Array.from({ length: 8 }, (_, i) => {
        const w = 900 + random(`fw${i}`) * 700;
        const span = W + w;
        const speed = (0.3 + (i % 3) * 0.35) * (i % 2 ? 1 : -1);
        const x = ((((random(`fx${i}`) * span + f * speed) % span) + span) % span) - w / 2;
        const y = H * (top + random(`fy${i}`) * (0.95 - top));
        const h = 240 + random(`fh${i}`) * 260;
        const a = 0.12 * amount * (1 + (i % 3) * 0.4);
        return (
          <div key={i} style={{ position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: '50%', background: `radial-gradient(ellipse, rgba(${tint},${a}) 0%, rgba(${tint},0) 70%)` }} />
        );
      })}
    </AbsoluteFill>
  );
};

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.7 }) => (
  <AbsoluteFill style={{ pointerEvents: 'none', background: `radial-gradient(ellipse 80% 65% at 50% 47%, rgba(0,0,0,0) 50%, rgba(0,0,0,${strength}) 100%)` }} />
);

const NOISE = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/></filter><rect width="256" height="256" filter="url(#n)" opacity="0.9"/></svg>',
)}")`;
export const Grain: React.FC<{ amount?: number }> = ({ amount = 0.08 }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', backgroundImage: NOISE, opacity: amount, mixBlendMode: 'overlay', backgroundPosition: `${Math.floor(random('g' + f) * 256)}px ${Math.floor(random('h' + f) * 256)}px` }} />
  );
};

/** Fireflies / dust */
export const Motes: React.FC<{ count?: number; color?: string; top?: number }> = ({ count = 14, color = '230,255,160', top = 0.4 }) => {
  const f = useCurrentFrame();
  return (
    <g>
      {Array.from({ length: count }, (_, i) => {
        const x = random(`mx${i}`) * W + n1(`mx${i}`, f / 80) * 90;
        const y = H * (top + random(`my${i}`) * (0.95 - top)) + n1(`my${i}`, f / 80) * 70;
        const a = Math.max(0, Math.sin(f / (15 + random(`mp${i}`) * 20) + i)) * 0.9;
        return <circle key={i} cx={x} cy={y} r={4} fill={`rgba(${color},${a})`} filter="url(#blur2)" />;
      })}
    </g>
  );
};
