import '@fontsource/cairo/700.css';
import '@fontsource/cairo/900.css';
import '@fontsource/reem-kufi/arabic-700.css';
import { useEffect, useState } from 'react';
import { AbsoluteFill, Sequence, continueRender, delayRender, interpolate, useCurrentFrame } from 'remotion';
import type { Timeline } from './types';
import { SCENES } from './scenes/Scenes';
import { Subtitles } from './Subtitles';
import { Mix } from './Mix';
import { Grain } from './draw/World';
import { FPS, clamp } from './draw/math';

const FADE = 8;

const Fader: React.FC<{ len: number; first: boolean; children: React.ReactNode }> = ({ len, first, children }) => {
  const f = useCurrentFrame();
  const o = Math.min(first ? 1 : interpolate(f, [0, FADE], [0, 1], clamp), interpolate(f, [len - FADE, len], [1, 0], clamp));
  return <AbsoluteFill style={{ opacity: o }}>{children}</AbsoluteFill>;
};

export const Main: React.FC<{ tl: Timeline | null }> = ({ tl }) => {
  const [h] = useState(() => delayRender('fonts'));
  useEffect(() => {
    Promise.all([document.fonts.load('900 60px Cairo', 'حمودي'), document.fonts.load('700 60px Cairo', 'حمودي'), document.fonts.load('700 60px "Reem Kufi"', 'الطنطل')]).then(() => continueRender(h));
  }, [h]);
  if (!tl) return null;
  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {tl.scenes.map((s, i) => {
        const from = Math.round(s.start * FPS);
        const len = Math.round(s.end * FPS) - from;
        const C = SCENES[s.id];
        const p = (k: number, off = 0) => Math.round((s.phrases[Math.min(k, s.phrases.length - 1)].start - s.start + off) * FPS);
        const pe = (k: number, off = 0) => Math.round((s.phrases[Math.min(k, s.phrases.length - 1)].end - s.start + off) * FPS);
        return (
          <Sequence key={s.id} from={from} durationInFrames={len} name={`مشهد ${s.id}`}>
            <Fader len={len} first={i === 0}>
              <C s={s} p={p} pe={pe} dur={len} />
            </Fader>
          </Sequence>
        );
      })}
      <Subtitles tl={tl} />
      <Grain />
      <Mix tl={tl} />
    </AbsoluteFill>
  );
};
