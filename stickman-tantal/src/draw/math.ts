import { interpolate, Easing } from 'remotion';
import { noise2D } from '@remotion/noise';

export const FPS = 30;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
/** eased 0→1 between frames a and b */
export const ramp = (f: number, a: number, b: number, ease = Easing.inOut(Easing.cubic)) =>
  interpolate(f, [a, b], [0, 1], { ...clamp, easing: ease });
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const n1 = (seed: string, x: number) => noise2D(seed, x, 0);
export const tremble = (f: number, amount: number, seed = 't') => n1(seed, f / 2.2) * amount;
