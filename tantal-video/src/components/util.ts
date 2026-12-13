import { noise2D } from '@remotion/noise';

/** Smooth flicker value around 1 (amount 0..1). */
export const flicker = (frame: number, seed: string, amount: number) => {
  const slow = noise2D(seed, frame / 18, 0) * 0.5;
  const fast = noise2D(seed + 'f', frame / 3.5, 1) * 0.5;
  return 1 + (slow * 0.6 + fast * 0.4) * amount;
};

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
