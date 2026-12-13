import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { noise2D } from '@remotion/noise';
import type { Timeline } from './types';

const YELLOW = '#FFD23F';
const LABEL: Record<string, string> = { '؟': '؟؟؟' };

/** Word-synced Arabic subtitles. Whole phrase visible; spoken words light up; key words yellow. */
export const Subtitles: React.FC<{ tl: Timeline; topScenes?: string[] }> = ({ tl, topScenes = [] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  let found: { ph: Timeline['scenes'][0]['phrases'][0]; scene: string; until: number } | null = null;
  for (const s of tl.scenes) {
    s.phrases.forEach((ph, i) => {
      const next = s.phrases[i + 1];
      const until = Math.min(ph.end + 0.5, next ? next.start : ph.end + 0.8);
      if (t >= ph.start - 0.05 && t < until) found = { ph, scene: s.id, until };
    });
  }
  if (!found) return null;
  const { ph, scene, until } = found as { ph: Timeline['scenes'][0]['phrases'][0]; scene: string; until: number };
  const startF = Math.round(ph.start * fps);
  const enter = spring({ frame: frame - startF, fps, config: { damping: 15, stiffness: 200 } });
  const exit = interpolate(frame, [until * fps - 5, until * fps], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const eerie = ph.speaker === '؟';
  const jx = eerie ? noise2D('sj', frame / 2.5, 0) * 4 : 0;
  const top = topScenes.includes(scene);
  return (
    <div
      style={{
        position: 'absolute', left: 60, right: 60, ...(top ? { top: 230 } : { bottom: 400 }),
        display: 'flex', flexDirection: 'column', alignItems: 'center', direction: 'rtl',
        opacity: Math.min(enter, exit), transform: `translateX(${jx}px) scale(${0.88 + 0.12 * enter})`,
      }}
    >
      {ph.speaker !== 'narrator' && (
        <div style={{ fontFamily: 'Cairo', fontWeight: 900, fontSize: 36, color: eerie ? '#9effc4' : YELLOW, background: 'rgba(0,0,0,0.6)', padding: '2px 24px', borderRadius: 30, marginBottom: 10 }}>
          {LABEL[ph.speaker] ?? ph.speaker}
        </div>
      )}
      <div
        style={{
          fontFamily: 'Cairo', fontWeight: 900, fontSize: 74, lineHeight: 1.4, textAlign: 'center',
          paintOrder: 'stroke fill', WebkitTextStroke: '11px rgba(0,0,0,0.95)',
          textShadow: '0 6px 18px rgba(0,0,0,0.85)',
        }}
      >
        {ph.words.map((w, i) => {
          const spoken = t >= w.at;
          return (
            <span key={i} style={{ display: 'inline-block', margin: '0 10px', color: w.hl ? YELLOW : eerie ? '#dfffe9' : '#fff', opacity: spoken ? 1 : 0.45 }}>
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
