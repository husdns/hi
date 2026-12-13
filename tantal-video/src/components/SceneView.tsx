import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import type { Scene, Timeline } from '../types';
import { Camera } from './Camera';
import { Backdrop } from './Backdrop';
import { Lanterns } from './Lanterns';
import { Eyes } from './Eyes';
import { Fog } from './Fog';
import { Particles } from './Particles';
import { PalmFronds } from './PalmFronds';
import { Grade, Vignette, DarkPulse, SpeedLines } from './Grade';
import { Subtitles } from './Subtitles';
import { TitleCard, EndCard } from './Cards';
import { clamp } from './util';

/** Cross-dissolve length between scenes (frames). */
export const FADE = 14;

export const SceneView: React.FC<{ scene: Scene; timeline: Timeline; first: boolean; last: boolean }> = ({ scene, timeline, first, last }) => {
  const frame = useCurrentFrame();
  const { fx } = scene;
  const opacity = first
    ? interpolate(frame, [0, 24], [0, 1], clamp)
    : interpolate(frame, [0, FADE], [0, 1], clamp);
  const endFade = last ? interpolate(frame, [scene.duration - 30, scene.duration], [1, 0], clamp) : 1;
  const sceneLen = scene.duration + (last ? 0 : FADE);

  return (
    <AbsoluteFill style={{ opacity: opacity * endFade }}>
      <Camera camera={scene.camera} duration={scene.duration} grade={fx.grade}>
        <Backdrop scene={scene} />
        <Lanterns lanterns={fx.lanterns ?? []} flickerAmount={fx.flicker ?? 0.15} seed={scene.id} />
        {fx.eyes && <Eyes {...fx.eyes} />}
      </Camera>

      {fx.palmSway && <PalmFronds seed={scene.id} />}
      <Fog amount={fx.fog ?? 0} grade={fx.grade} seed={scene.id} />
      {fx.fireflies ? <Particles kind="firefly" count={fx.fireflies} seed={scene.id} /> : null}
      {fx.dust ? <Particles kind="dust" count={fx.dust} seed={scene.id} /> : null}
      {fx.embers ? <Particles kind="ember" count={fx.embers} seed={scene.id} /> : null}
      {fx.speedLines && <SpeedLines />}
      <Grade grade={fx.grade} />
      {fx.darkPulse && <DarkPulse />}
      <Vignette strength={fx.grade === 'flashback' ? 0.85 : 0.65} />

      {fx.titleCard && <TitleCard timeline={timeline} />}
      {scene.endCard && <EndCard timeline={timeline} duration={scene.duration} />}
      <Subtitles captions={scene.captions} position={scene.captionPosition} speakers={timeline.speakers} />

      {/* audio */}
      {scene.lines.map((l) =>
        l.audio ? (
          <Sequence key={l.id} from={l.from} durationInFrames={l.durationInFrames + 5} layout="none">
            <Audio src={staticFile(l.audio)} />
          </Sequence>
        ) : null,
      )}
      {scene.sfx.map((s, i) =>
        s.src ? (
          <Sequence key={`${s.key}${i}`} from={s.from} layout="none">
            <Audio src={staticFile(s.src)} volume={s.volume} />
          </Sequence>
        ) : null,
      )}
      {scene.ambience.map((b) =>
        b.src ? (
          <Audio
            key={b.key}
            src={staticFile(b.src)}
            loop
            volume={(f) =>
              b.volume *
              interpolate(f, [0, FADE + 6], [first ? 0 : 0.2, 1], clamp) *
              interpolate(f, [sceneLen - FADE - 6, sceneLen], [1, 0], clamp)
            }
          />
        ) : null,
      )}
    </AbsoluteFill>
  );
};
