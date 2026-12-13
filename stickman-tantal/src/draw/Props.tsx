import { useCurrentFrame } from 'remotion';
import { n1 } from './math';

/** Big phone (close-ups): battery screen, dead screen, or a voice-message notification. */
export const BigPhone: React.FC<{
  x: number; y: number; scale?: number; mode: 'battery' | 'off' | 'message' | 'lock';
  percent?: number; play?: number; shake?: number;
}> = ({ x, y, scale = 1, mode, percent = 1, play = 0, shake = 0 }) => {
  const f = useCurrentFrame();
  const sx = n1('ps', f / 1.8) * shake * 8;
  const sy = n1('pt', f / 1.8) * shake * 8;
  const blink = Math.floor(f / 12) % 2 === 0;
  const low = percent <= 5;
  return (
    <g transform={`translate(${x + sx},${y + sy}) scale(${scale})`} fontFamily="Cairo" direction="rtl">
      <rect x={-210} y={-420} width={420} height={840} rx={56} fill="#0d0d0f" stroke="#3a3a42" strokeWidth={8} />
      <rect x={-188} y={-392} width={376} height={784} rx={40} fill={mode === 'off' ? '#000' : '#0f1830'} />
      {mode === 'battery' && (
        <g>
          <text x={0} y={-230} textAnchor="middle" fontSize={64} fontWeight={900} fill="#fff">1:21</text>
          <g transform="translate(0,-40)">
            <rect x={-110} y={-55} width={210} height={110} rx={18} fill="none" stroke={low ? '#ff3b3b' : '#fff'} strokeWidth={10} />
            <rect x={102} y={-22} width={16} height={44} rx={5} fill={low ? '#ff3b3b' : '#fff'} />
            <rect x={-96} y={-41} width={Math.max(6, (182 * percent) / 100)} height={82} rx={8} fill={low ? (blink ? '#ff3b3b' : '#5a1010') : percent < 25 ? '#ffb020' : '#4cd964'} />
          </g>
          <text x={0} y={120} textAnchor="middle" fontSize={92} fontWeight={900} fill={low ? '#ff3b3b' : '#ffb020'}>{percent}%</text>
          {low && <text x={0} y={200} textAnchor="middle" fontSize={34} fontWeight={700} fill="#ffb3b3">البطارية منخفضة جداً</text>}
        </g>
      )}
      {mode === 'message' && (
        <g>
          <text x={0} y={-250} textAnchor="middle" fontSize={56} fontWeight={900} fill="#fff">3:33</text>
          <rect x={-170} y={-150} width={340} height={230} rx={28} fill="#1c2742" stroke="#2d3c66" strokeWidth={3} />
          <text x={140} y={-100} textAnchor="start" fontSize={30} fontWeight={700} fill="#9fb3e6">رسالة صوتية</text>
          <text x={140} y={-58} textAnchor="start" fontSize={36} fontWeight={900} fill="#fff">رقم مجهول</text>
          {Array.from({ length: 22 }, (_, i) => {
            const h = 8 + Math.abs(Math.sin(i * 1.7) * 34) + (play > 0 ? Math.abs(n1('w' + i, f / 3)) * 30 * play : 0);
            const lit = i / 22 < play;
            return <rect key={i} x={-130 + i * 12} y={10 - h / 2} width={7} height={h} rx={3} fill={lit ? '#9effc4' : '#5c6a90'} />;
          })}
          <circle cx={-148} cy={10} r={0} />
        </g>
      )}
      <rect x={-50} y={-380} width={100} height={18} rx={9} fill="#000" />
    </g>
  );
};

/** Small battery badge for the walking scenes */
export const BatteryBadge: React.FC<{ x: number; y: number; percent: number; opacity: number }> = ({ x, y, percent, opacity }) => (
  <g transform={`translate(${x},${y})`} opacity={opacity} fontFamily="Cairo">
    <rect x={-150} y={-55} width={300} height={110} rx={55} fill="rgba(0,0,0,0.65)" />
    <rect x={-120} y={-24} width={90} height={48} rx={9} fill="none" stroke="#fff" strokeWidth={5} />
    <rect x={-28} y={-10} width={8} height={20} rx={3} fill="#fff" />
    <rect x={-114} y={-18} width={(78 * percent) / 100} height={36} rx={5} fill={percent < 5 ? '#ff3b3b' : '#ffb020'} />
    <text x={70} y={18} textAnchor="middle" fontSize={50} fontWeight={900} fill={percent < 5 ? '#ff3b3b' : '#ffb020'}>{percent}%</text>
  </g>
);

/** Café set: bench, low table, tea glasses, hanging lamp. */
export const Cafe: React.FC<{ y: number; lamp?: number }> = ({ y, lamp = 1 }) => {
  const f = useCurrentFrame();
  const fl = 0.85 + n1('lamp', f / 6) * 0.15;
  return (
    <g>
      <circle cx={540} cy={y - 820} r={520} fill="url(#warm)" opacity={0.55 * lamp * fl} />
      <line x1={540} y1={0} x2={540} y2={y - 860} stroke="#2a1d14" strokeWidth={5} />
      <path d={`M500,${y - 860} L580,${y - 860} L560,${y - 800} L520,${y - 800} Z`} fill="#c48a2c" />
      <circle cx={540} cy={y - 790} r={18} fill="#ffe7a8" opacity={fl} />
      {/* back wall decorations */}
      <rect x={120} y={y - 640} width={180} height={120} rx={10} fill="#3a2418" stroke="#6b4226" strokeWidth={6} />
      <rect x={780} y={y - 660} width={160} height={200} rx={80} fill="#24152a" stroke="#6b4226" strokeWidth={6} />
      {/* bench (left) */}
      <rect x={40} y={y - 78} width={420} height={22} rx={6} fill="#6b4226" />
      <rect x={60} y={y - 56} width={16} height={56} fill="#4a2d1a" />
      <rect x={420} y={y - 56} width={16} height={56} fill="#4a2d1a" />
      {/* table */}
      <rect x={480} y={y - 120} width={200} height={18} rx={5} fill="#7a4d2a" />
      <rect x={570} y={y - 102} width={20} height={102} fill="#4a2d1a" />
      {[515, 560, 640].map((gx, i) => (
        <g key={i}>
          <path d={`M${gx - 11},${y - 160} L${gx + 11},${y - 160} L${gx + 6},${y - 122} L${gx - 6},${y - 122} Z`} fill="rgba(200,60,20,0.85)" stroke="#ffe" strokeWidth={2} />
          <path d={`M${gx},${y - 170} q${6 + n1('st' + i, f / 20) * 5},-20 0,-40`} stroke="rgba(255,255,255,0.35)" strokeWidth={3} fill="none" />
        </g>
      ))}
    </g>
  );
};

/** Long, inhuman footprints appearing one by one, ending suddenly. */
export const Footprints: React.FC<{ progress: number; y: number; color?: string }> = ({ progress, y, color = 'rgba(40,25,15,0.75)' }) => {
  const N = 7;
  return (
    <g>
      {Array.from({ length: N }, (_, i) => {
        const t = i / N;
        if (t > progress) return null;
        const x = 1020 - i * 120;
        const yy = y + (i % 2 ? -26 : 26) + i * 18;
        const a = Math.min(1, (progress - t) * N);
        return (
          <g key={i} opacity={a} transform={`translate(${x},${yy}) rotate(${-8 + (i % 2) * 4})`}>
            <ellipse cx={0} cy={0} rx={62} ry={15} fill={color} />
            {[0, 1, 2, 3].map((k) => (
              <ellipse key={k} cx={-72 - k * 3} cy={-12 + k * 8} rx={12} ry={4} fill={color} />
            ))}
          </g>
        );
      })}
    </g>
  );
};
