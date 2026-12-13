import '@fontsource/cairo/arabic-700.css';
import '@fontsource/cairo/arabic-900.css';
import '@fontsource/reem-kufi/arabic-700.css';
import { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, interpolate, staticFile } from 'remotion';
import type { Timeline } from './types';
import { SceneView, FADE } from './components/SceneView';
import { Grain } from './components/Grain';
import { voiceActivity } from './components/audio';

const useFonts = () => {
  const [handle] = useState(() => delayRender('Loading Arabic fonts'));
  useEffect(() => {
    Promise.all([
      document.fonts.load('900 60px Cairo', 'جاسم'),
      document.fonts.load('700 60px Cairo', 'جاسم'),
      document.fonts.load('700 60px "Reem Kufi"', 'الطنطل'),
    ]).then(() => continueRender(handle));
  }, [handle]);
};

export const Video: React.FC<{ timeline: Timeline | null }> = ({ timeline }) => {
  useFonts();
  if (!timeline) return null;
  const last = timeline.scenes.length - 1;
  const voice = voiceActivity(timeline);
  const { music } = timeline;

  return (
    <AbsoluteFill style={{ backgroundColor: '#03060d' }}>
      {timeline.scenes.map((scene, i) => (
        <Sequence
          key={scene.id}
          from={scene.from}
          durationInFrames={scene.duration + (i < last ? FADE : 0)}
          name={`${scene.id} ${scene.title}`}
        >
          <SceneView scene={scene} timeline={timeline} first={i === 0} last={i === last} />
        </Sequence>
      ))}

      {music.src && (
        <Audio
          src={staticFile(music.src)}
          loop
          volume={(f) => {
            const fadeIn = interpolate(f, [0, 45], [0, 1], { extrapolateRight: 'clamp' });
            const fadeOut = interpolate(f, [timeline.durationInFrames - 75, timeline.durationInFrames], [1, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            // duck under narration
            const v = music.volume - (music.volume - music.duckTo) * voice(f);
            return v * fadeIn * fadeOut;
          }}
        />
      )}

      <Grain />
      {timeline.draft && (
        <div
          style={{
            position: 'absolute', top: 40, left: 40, padding: '8px 18px', borderRadius: 10,
            background: 'rgba(200,30,30,0.85)', color: '#fff', fontFamily: 'Cairo', fontWeight: 700, fontSize: 30,
          }}
        >
          مسودة — بدون رسوم/صوت نهائي
        </div>
      )}
    </AbsoluteFill>
  );
};
