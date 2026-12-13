export type Word = { text: string; hl: boolean; at: number };
export type Caption = { speaker: string; from: number; to: number; words: Word[] };
export type Line = { id: string; speaker: string; tone: string; audio: string | null; from: number; durationInFrames: number };
export type Cue = { key: string; src: string | null; from: number; volume: number };
export type Bed = { key: string; src: string | null; volume: number };

export type Camera = {
  type: 'push-in' | 'pull-out' | 'pan-left' | 'pan-right' | 'pan-up' | 'pan-down' | 'drift' | 'static';
  from?: number;
  to?: number;
  x?: [number, number];
  y?: [number, number];
  focus?: [number, number];
  shake?: number;
};

export type Grade = 'night' | 'warm-interior' | 'flashback' | 'dawn' | 'sunset';

export type Fx = {
  fog?: number;
  fireflies?: number;
  dust?: number;
  embers?: number;
  grade?: Grade;
  lanterns?: [number, number, number][];
  flicker?: number;
  palmSway?: boolean;
  darkPulse?: boolean;
  speedLines?: boolean;
  titleCard?: boolean;
  eyes?: { x: number; y: number; size: number; appearAt: number };
};

export type Scene = {
  id: string;
  title: string;
  imageDescription: string;
  from: number;
  duration: number;
  image: string | null;
  clip: string | null;
  camera: Camera;
  fx: Fx;
  captionPosition: 'top' | 'bottom';
  endCard: boolean;
  lines: Line[];
  captions: Caption[];
  sfx: Cue[];
  ambience: Bed[];
};

export type Timeline = {
  title: string;
  subtitle: string;
  disclaimer: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  draft: boolean;
  music: { key: string; src: string | null; volume: number; duckTo: number };
  speakers: Record<string, string>;
  scenes: Scene[];
};
