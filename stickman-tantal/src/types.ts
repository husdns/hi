export type Word = { text: string; hl: boolean; at: number };
export type Phrase = { speaker: string; words: Word[]; start: number; end: number };
export type SceneT = { id: string; start: number; end: number; speechStart: number; speechEnd: number; phrases: Phrase[] };
export type Timeline = { audio: string; audioDuration: number; duration: number; scenes: SceneT[] };

/** What every scene component receives. Times are frames relative to the scene start. */
export type SceneProps = {
  s: SceneT;
  /** frame where phrase i starts (+ optional seconds offset) */
  p: (i: number, offsetSec?: number) => number;
  /** frame where phrase i ends */
  pe: (i: number, offsetSec?: number) => number;
  dur: number;
};
