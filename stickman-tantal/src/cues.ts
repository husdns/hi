/**
 * Sound design per scene. `at` = [phrase index, offset seconds] relative to that phrase's start,
 * or a plain number = seconds from the scene start. Files are synthesized by tools/sfx.py.
 */
export type At = [number, number] | number;
export type Cue = { src: string; at: At; vol: number };
export type Bed = { src: string; vol: number; quiet?: [At, At, number][] };

export const BEDS: Record<string, Bed[]> = {
  '01': [{ src: 'amb_wind', vol: 0.35 }, { src: 'amb_crickets', vol: 0.3 }],
  '02': [{ src: 'amb_cafe', vol: 0.32 }],
  '03': [{ src: 'amb_wind', vol: 0.4 }, { src: 'amb_crickets', vol: 0.45 }],
  '04': [{ src: 'amb_wind', vol: 0.35, quiet: [[[2, -0.2], [5, 0], 0.15]] }, { src: 'amb_crickets', vol: 0.4, quiet: [[[1, 0.5], [5, 0], 0]] }],
  '05': [{ src: 'amb_wind', vol: 0.35 }, { src: 'drone', vol: 0.3, quiet: [[0, [2, 0], 0]] }],
  '06': [{ src: 'amb_wind', vol: 0.3 }, { src: 'drone', vol: 0.4, quiet: [[0, [2, 0], 0]] }],
  '07': [{ src: 'amb_wind', vol: 0.12 }],
  '08': [{ src: 'drone', vol: 0.5 }, { src: 'amb_wind', vol: 0.2 }],
  '09': [{ src: 'drone', vol: 0.4 }],
  '10': [{ src: 'drone', vol: 0.55, quiet: [[[8, 0.6], 999, 0]] }],
  '11': [{ src: 'amb_dawn', vol: 0.45 }],
  '12': [{ src: 'amb_cafe', vol: 0.22, quiet: [[[4, 0], 999, 0.05]] }, { src: 'drone', vol: 0.45, quiet: [[0, [4, 0], 0]] }],
};

export const CUES: Record<string, Cue[]> = {
  '01': [
    { src: 'owl', at: [1, 1.0], vol: 0.45 },
    { src: 'whisper', at: [4, -0.6], vol: 0.5 },
    { src: 'hit', at: [5, -0.88], vol: 0.85 },
  ],
  '02': [
    { src: 'whoosh', at: 0.1, vol: 0.4 },
    { src: 'laugh', at: [4, 0.1], vol: 0.55 },
  ],
  '03': [
    { src: 'whoosh', at: 0.1, vol: 0.4 },
    { src: 'steps_walk', at: [0, 1.0], vol: 0.6 },
    { src: 'steps_walk', at: [2, 0], vol: 0.55 },
    { src: 'owl', at: [3, 0.6], vol: 0.35 },
    { src: 'phone_beep', at: [5, 0], vol: 0.5 },
  ],
  '04': [
    { src: 'steps_walk', at: [0, 0], vol: 0.6 },
    { src: 'steps_heavy', at: [1, 0.4], vol: 0.95 },
    { src: 'whoosh', at: [3, 0], vol: 0.6 },
    { src: 'boom', at: [4, 0], vol: 0.4 },
    { src: 'heartbeat', at: [5, 0], vol: 0.7 },
  ],
  '05': [
    { src: 'steps_walk', at: [0, 0], vol: 0.55 },
    { src: 'steps_heavy', at: [1, 0], vol: 0.8 },
    { src: 'stinger', at: [3, -0.2], vol: 0.45 },
    { src: 'boom', at: [5, 0], vol: 0.35 },
    { src: 'whisper', at: [6, 0], vol: 0.35 },
  ],
  '06': [
    { src: 'steps_walk', at: [0, 0.5], vol: 0.55 },
    { src: 'hit', at: [2, -0.88], vol: 1.0 },
    { src: 'stinger', at: [2, 0], vol: 0.55 },
    { src: 'heartbeat', at: [3, 0], vol: 0.8 },
  ],
  '07': [
    { src: 'whoosh', at: 0.05, vol: 0.5 },
    { src: 'riser', at: [3, 0], vol: 0.25 },
  ],
  '08': [
    { src: 'whisper', at: [2, -0.4], vol: 0.7 },
    { src: 'stinger', at: [2, 0], vol: 0.35 },
    { src: 'boom', at: [5, 0.2], vol: 0.6 },
  ],
  '09': [
    { src: 'heartbeat', at: [0, 0], vol: 0.8 },
    { src: 'phone_beep', at: [2, 0], vol: 0.7 },
    { src: 'phone_beep', at: [2, 1.0], vol: 0.6 },
    { src: 'phone_off', at: [3, 0.8], vol: 0.9 },
    { src: 'boom', at: [3, 0.85], vol: 0.6 },
  ],
  '10': [
    { src: 'steps_heavy', at: [1, 0], vol: 0.9 },
    { src: 'whisper', at: [2, 0], vol: 0.6 },
    { src: 'heartbeat', at: [3, 0], vol: 0.9 },
    { src: 'heartbeat', at: [5, 0], vol: 0.9 },
    { src: 'hit', at: [8, -0.4], vol: 1.0 },
  ],
  '11': [
    { src: 'steps_walk', at: [1, 0], vol: 0.4 },
    { src: 'boom', at: [5, 0.3], vol: 0.55 },
  ],
  '12': [
    { src: 'riser', at: [4, -1.5], vol: 0.4 },
    { src: 'notification', at: [6, 0], vol: 0.8 },
    { src: 'whisper', at: [7, -0.3], vol: 0.7 },
    { src: 'hit', at: [7, 1.2], vol: 1.0 },
  ],
};

/** Music level per scene (the Hijaz oud/pad bed) */
export const MUSIC: Record<string, number> = {
  '01': 0.5, '02': 0.25, '03': 0.35, '04': 0.2, '05': 0.3, '06': 0.25, '07': 0.75, '08': 0.15, '09': 0.1, '10': 0.12, '11': 0.55, '12': 0.35,
};
