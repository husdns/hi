import { AbsoluteFill, Img, OffthreadVideo, staticFile } from 'remotion';
import type { Scene } from '../types';

const DRAFT_BG: Record<string, string> = {
  night: 'linear-gradient(180deg, #0b1630 0%, #0d1f3d 45%, #142a2a 100%)',
  'warm-interior': 'linear-gradient(180deg, #3a2412 0%, #5b3418 60%, #2a170b 100%)',
  flashback: 'linear-gradient(180deg, #3b2a17 0%, #6b4a26 60%, #2d1e0f 100%)',
  dawn: 'linear-gradient(180deg, #f3c77a 0%, #b9a26a 45%, #4c5a3a 100%)',
  sunset: 'linear-gradient(180deg, #1b2450 0%, #a4466a 45%, #f08a3c 75%, #2a1a12 100%)',
};

/** The painted scene (animated clip > still image > clearly-labelled draft placeholder). */
export const Backdrop: React.FC<{ scene: Scene }> = ({ scene }) => {
  if (scene.clip) {
    return <OffthreadVideo src={staticFile(scene.clip)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
  }
  if (scene.image) {
    return <Img src={staticFile(scene.image)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
  }
  if (scene.fx.titleCard) return <AbsoluteFill style={{ background: DRAFT_BG.night }} />;
  return (
    <AbsoluteFill
      style={{
        background: DRAFT_BG[scene.fx.grade ?? 'night'],
        alignItems: 'center',
        justifyContent: 'center',
        padding: 90,
        direction: 'rtl',
        fontFamily: 'Cairo',
        color: 'rgba(255,255,255,0.55)',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 34, fontWeight: 700, color: 'rgba(255,210,63,0.7)', marginBottom: 16 }}>
        مشهد {scene.id.slice(1)} — بانتظار الرسم
      </div>
      <div style={{ fontSize: 56, fontWeight: 900, color: 'rgba(255,255,255,0.75)', marginBottom: 30 }}>{scene.title}</div>
      <div style={{ fontSize: 26, direction: 'ltr', lineHeight: 1.45, maxWidth: 860, fontFamily: 'sans-serif' }}>
        {scene.imageDescription}
      </div>
    </AbsoluteFill>
  );
};
