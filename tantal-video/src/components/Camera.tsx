import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { noise2D } from '@remotion/noise';
import type { Camera as Cam, Grade } from '../types';
import { clamp } from './util';

const DEFAULT_PAN: Record<string, { x?: [number, number]; y?: [number, number] }> = {
  'pan-left': { x: [3, -3] },
  'pan-right': { x: [-3, 3] },
  'pan-up': { y: [3, -3] },
  'pan-down': { y: [-3, 3] },
};

/** Cinematic camera: eased zoom / pan over the whole scene, optional handheld shake. */
export const Camera: React.FC<{ camera: Cam; duration: number; grade?: Grade; children: React.ReactNode }> = ({ camera, duration, grade, children }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, duration], [0, 1], { ...clamp, easing: Easing.inOut(Easing.sin) });
  const shake = camera.shake ?? 0;
  const pan = { ...DEFAULT_PAN[camera.type], ...(camera.x ? { x: camera.x } : {}), ...(camera.y ? { y: camera.y } : {}) };
  const scale = interpolate(p, [0, 1], [camera.from ?? 1.05, camera.to ?? camera.from ?? 1.05]) * (1 + shake * 0.035);
  const x = pan.x ? interpolate(p, [0, 1], pan.x) : 0;
  const y = pan.y ? interpolate(p, [0, 1], pan.y) : 0;
  const sx = shake ? noise2D('sx', frame / 9, 0) * shake * 14 + noise2D('sx2', frame / 2.5, 0) * shake * 4 : 0;
  const sy = shake ? noise2D('sy', frame / 9, 0) * shake * 14 + noise2D('sy2', frame / 2.5, 0) * shake * 4 : 0;
  const rot = shake ? noise2D('r', frame / 14, 0) * shake * 0.6 : 0;
  const [fx, fy] = camera.focus ?? [50, 50];

  const filter =
    grade === 'flashback'
      ? `sepia(0.6) saturate(0.85) contrast(0.95) brightness(${1.02 + noise2D('fb', frame / 2, 0) * 0.04})`
      : undefined;

  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <AbsoluteFill
        style={{
          transformOrigin: `${fx}% ${fy}%`,
          transform: `translate(${x}%, ${y}%) translate(${sx}px, ${sy}px) rotate(${rot}deg) scale(${scale})`,
          filter,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
