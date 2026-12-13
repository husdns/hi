import { Audio, Sequence, interpolate, staticFile } from 'remotion';
import type { Timeline } from './types';
import { BEDS, CUES, MUSIC, type At } from './cues';
import { FPS, clamp } from './draw/math';

const resolve = (tl: Timeline, sceneIdx: number, at: At) => {
  const s = tl.scenes[sceneIdx];
  if (typeof at === 'number') return at >= 999 ? s.end : s.start + at;
  const ph = s.phrases[Math.min(at[0], s.phrases.length - 1)];
  return ph.start + at[1];
};

/** Full sound mix: processed narration + ghost layer + ambience beds + one-shots + music. */
export const Mix: React.FC<{ tl: Timeline }> = ({ tl }) => {
  const ghost = tl.scenes.flatMap((s) => s.phrases.filter((p) => p.speaker === '؟').map((p) => [p.start, p.end] as const));
  const ghostVol = (f: number) => {
    const t = f / FPS;
    let v = 0;
    for (const [a, b] of ghost) v = Math.max(v, interpolate(t, [a - 0.15, a, b + 0.3, b + 1.2], [0, 1, 1, 0], clamp));
    return v * 0.6;
  };
  const total = Math.round(tl.duration * FPS);
  // 0..1: how much the narrator is talking around frame f (for ducking everything else)
  const spans = tl.scenes.flatMap((s) => s.phrases.map((p) => [p.start, p.end] as const));
  const speech = (f: number) => {
    const t = f / FPS;
    let v = 0;
    for (const [a, b] of spans) v = Math.max(v, interpolate(t, [a - 0.25, a, b, b + 0.35], [0, 1, 1, 0], clamp));
    return v;
  };
  const DUCK_BED = 0.22; // beds/music level while speaking
  const DUCK_SFX = 0.35; // one-shots level while speaking
  const SFX_GAIN = 0.5;
  const BED_GAIN = 0.45;
  const sceneAt = (t: number) => Math.max(0, tl.scenes.findIndex((s) => t >= s.start && t < s.end));
  const musicVol = (f: number) => {
    const t = f / FPS;
    const i = sceneAt(t);
    const s = tl.scenes[i];
    const cur = MUSIC[s.id] ?? 0.3;
    const prev = i > 0 ? MUSIC[tl.scenes[i - 1].id] ?? 0.3 : cur;
    let v = interpolate(t, [s.start, s.start + 1.2], [prev, cur], clamp);
    if (s.id === '10') v *= interpolate(t, [resolve(tl, i, [8, 0.4]), resolve(tl, i, [8, 0.6])], [1, 0], clamp);
    return v * 0.32 * interpolate(f, [total - 60, total], [1, 0], clamp);
  };

  return (
    <>
      <Audio src={staticFile('audio/voice.wav')} volume={(f) => 1 - ghostVol(f) * 0.15} />
      <Audio src={staticFile('audio/ghost.wav')} volume={ghostVol} />
      <Audio src={staticFile('sfx/music.wav')} volume={(f) => musicVol(f) * (1 - (1 - DUCK_BED) * speech(f))} />
      {tl.scenes.map((s, i) => {
        const from = Math.round(s.start * FPS);
        const len = Math.round((s.end - s.start) * FPS) + 20;
        return (
          <Sequence key={s.id} from={from} durationInFrames={len} layout="none">
            {(BEDS[s.id] ?? []).map((b, k) => (
              <Audio
                key={k}
                src={staticFile(`sfx/${b.src}.wav`)}
                loop
                volume={(f) => {
                  let v = BED_GAIN * b.vol * (1 - (1 - DUCK_BED) * speech(from + f)) * interpolate(f, [0, 20], [i ? 0.3 : 0, 1], clamp) * interpolate(f, [len - 25, len], [1, 0], clamp);
                  for (const [a, z, lvl] of b.quiet ?? []) {
                    const ta = (resolve(tl, i, a) - s.start) * FPS;
                    const tz = (resolve(tl, i, z) - s.start) * FPS;
                    const q = interpolate(f, [ta - 6, ta, tz, tz + 10], [0, 1, 1, 0], clamp);
                    v *= 1 - q * (1 - lvl);
                  }
                  return v;
                }}
              />
            ))}
            {(CUES[s.id] ?? []).map((c, k) => {
              const at = Math.round((resolve(tl, i, c.at) - s.start) * FPS);
              return (
                <Sequence key={k} from={Math.max(0, at)} layout="none">
                  <Audio src={staticFile(`sfx/${c.src}.wav`)} volume={(g) => SFX_GAIN * c.vol * (1 - (1 - DUCK_SFX) * speech(from + at + g))} />
                </Sequence>
              );
            })}
          </Sequence>
        );
      })}
    </>
  );
};
