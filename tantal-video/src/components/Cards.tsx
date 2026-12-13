import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { noise2D } from '@remotion/noise';
import type { Timeline } from '../types';
import { clamp } from './util';

const titleStyle = (size: number): React.CSSProperties => ({
  fontFamily: '"Reem Kufi"',
  fontWeight: 700,
  fontSize: size,
  color: '#efe6d2',
  lineHeight: 1.1,
  textShadow: '0 0 30px rgba(255,90,40,0.55), 0 0 80px rgba(180,30,10,0.45), 0 8px 20px rgba(0,0,0,0.9)',
});

/** Opening title: "الطنطل" flickers in out of the dark like a failing lantern. */
export const TitleCard: React.FC<{ timeline: Timeline }> = ({ timeline }) => {
  const frame = useCurrentFrame();
  const appear = interpolate(frame, [4, 40], [0, 1], clamp);
  const flick = frame < 50 ? (noise2D('title', frame / 2, 0) > -0.2 ? 1 : 0.25) : 1;
  const blur = interpolate(frame, [4, 40], [18, 0], clamp);
  const sub = interpolate(frame, [36, 60], [0, 1], clamp);
  const [main, rest] = timeline.subtitle.split('..').map((s) => s.trim());
  return (
    <AbsoluteFill style={{ alignItems: 'center', direction: 'rtl', paddingTop: 470 }}>
      <div style={{ ...titleStyle(230), opacity: appear * flick, filter: `blur(${blur}px)`, transform: `scale(${1.08 - 0.08 * appear})` }}>
        {main}
      </div>
      <div
        style={{
          fontFamily: 'Cairo', fontWeight: 700, fontSize: 56, color: '#f3e9d6', marginTop: 24, opacity: sub,
          textShadow: '0 4px 14px rgba(0,0,0,0.95)', transform: `translateY(${(1 - sub) * 20}px)`,
        }}
      >
        {rest}
      </div>
      <div style={{ width: 320 * sub, height: 3, background: 'linear-gradient(90deg, transparent, #FFD23F, transparent)', marginTop: 28 }} />
      <div
        style={{
          position: 'absolute', top: 1240, left: 90, right: 90, textAlign: 'center',
          fontFamily: 'Cairo', fontWeight: 700, fontSize: 32, color: 'rgba(255,255,255,0.8)', opacity: sub,
          textShadow: '0 3px 10px rgba(0,0,0,0.95)',
        }}
      >
        {timeline.disclaimer}
      </div>
    </AbsoluteFill>
  );
};

/** Closing card over the last seconds of the final scene. */
export const EndCard: React.FC<{ timeline: Timeline; duration: number }> = ({ timeline, duration }) => {
  const frame = useCurrentFrame();
  const start = duration - 95;
  const a = interpolate(frame, [start, start + 30], [0, 1], clamp);
  if (a <= 0) return null;
  return (
    <AbsoluteFill style={{ background: `rgba(0,0,0,${0.55 * a})`, alignItems: 'center', justifyContent: 'center', direction: 'rtl' }}>
      <div style={{ ...titleStyle(180), opacity: a }}>{timeline.title.split('..')[0]}</div>
      <div style={{ fontFamily: 'Cairo', fontWeight: 700, fontSize: 44, color: '#e9dfcb', opacity: a, marginTop: 20, textShadow: '0 4px 12px #000' }}>
        حكاية شعبية من البصرة
      </div>
    </AbsoluteFill>
  );
};
