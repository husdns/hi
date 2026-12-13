import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { noise2D } from '@remotion/noise';
import type { Caption } from '../types';
import { clamp } from './util';

const YELLOW = '#FFD23F';

/**
 * Burned-in Arabic subtitles synced word-by-word to the voice:
 * spoken words light up, key words are yellow, black outline + shadow,
 * placed in a safe band (top or bottom) that avoids faces and TikTok UI.
 */
export const Subtitles: React.FC<{ captions: Caption[]; position: 'top' | 'bottom'; speakers: Record<string, string> }> = ({ captions, position, speakers }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cap = captions.find((c) => frame >= c.from && frame < c.to);
  if (!cap) return null;

  const enter = spring({ frame: frame - cap.from, fps, config: { damping: 16, stiffness: 180 } });
  const exit = interpolate(frame, [cap.to - 5, cap.to], [1, 0], clamp);
  const dialogue = cap.speaker !== 'narrator';
  const eerie = cap.speaker === 'tantal';
  const jx = eerie ? noise2D('tj', frame / 3, 0) * 3 : 0;
  const jy = eerie ? noise2D('tj', 0, frame / 3) * 3 : 0;

  return (
    <div
      style={{
        position: 'absolute',
        left: 70,
        right: 70,
        ...(position === 'top' ? { top: 250 } : { bottom: 380 }),
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        direction: 'rtl',
        opacity: Math.min(enter, exit),
        transform: `translate(${jx}px, ${jy}px) scale(${0.9 + 0.1 * enter})`,
      }}
    >
      {dialogue && (
        <div
          style={{
            fontFamily: 'Cairo', fontWeight: 700, fontSize: 34, color: eerie ? '#bfe9c9' : YELLOW,
            background: 'rgba(0,0,0,0.55)', padding: '2px 22px', borderRadius: 30, marginBottom: 10,
          }}
        >
          {speakers[cap.speaker] ?? ''}
        </div>
      )}
      <div
        style={{
          fontFamily: 'Cairo',
          fontWeight: 900,
          fontSize: 70,
          lineHeight: 1.45,
          textAlign: 'center',
          paintOrder: 'stroke fill',
          WebkitTextStroke: '10px rgba(0,0,0,0.92)',
          textShadow: '0 6px 18px rgba(0,0,0,0.85), 0 0 4px rgba(0,0,0,0.9)',
        }}
      >
        {cap.words.map((w, i) => {
          const spoken = frame >= w.at;
          const pop = spring({ frame: frame - w.at, fps, config: { damping: 12, stiffness: 220 }, durationInFrames: 10 });
          const base = eerie ? '#d8f5dc' : '#ffffff';
          return (
            <span
              key={i}
              style={{
                display: 'inline-block',
                margin: '0 8px',
                color: w.hl ? YELLOW : base,
                opacity: spoken ? 1 : 0.42,
                transform: `scale(${spoken && w.hl ? 1 + 0.08 * (1 - pop) + 0.04 : 1})`,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
