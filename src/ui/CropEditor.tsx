import { useRef, useState } from 'react';

export interface Rect { x: number; y: number; w: number; h: number }

/** Simple 4-corner crop box over an image. Values are fractions (0..1). */
export function CropEditor({ src, value, onChange }: { src: string; value: Rect; onChange: (r: Rect) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<null | 'tl' | 'tr' | 'bl' | 'br'>(null);

  const move = (e: React.PointerEvent) => {
    if (!drag || !box.current) return;
    const b = box.current.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width));
    const py = Math.min(1, Math.max(0, (e.clientY - b.top) / b.height));
    let { x, y, w, h } = value;
    const x2 = x + w, y2 = y + h;
    const min = 0.08;
    if (drag === 'tl') { x = Math.min(px, x2 - min); y = Math.min(py, y2 - min); w = x2 - x; h = y2 - y; }
    if (drag === 'tr') { y = Math.min(py, y2 - min); w = Math.max(min, px - x); h = y2 - y; }
    if (drag === 'bl') { x = Math.min(px, x2 - min); w = x2 - x; h = Math.max(min, py - y); }
    if (drag === 'br') { w = Math.max(min, px - x); h = Math.max(min, py - y); }
    onChange({ x, y, w, h });
  };

  const handle = (pos: 'tl' | 'tr' | 'bl' | 'br') => {
    const left = pos.endsWith('l') ? value.x : value.x + value.w;
    const top = pos.startsWith('t') ? value.y : value.y + value.h;
    return (
      /* rtl-audit-ignore: crop box lives in a dir=ltr image coordinate space on purpose */
      <button type="button" aria-label="مقبض القص"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); setDrag(pos); }}
        className="absolute size-11 -translate-x-1/2 -translate-y-1/2 touch-none" style={{ left: `${left * 100}%`, top: `${top * 100}%` }}>
        <span className="absolute inset-3 rounded-full border-2 border-white bg-gold shadow" />
      </button>
    );
  };

  return (
    <div ref={box} dir="ltr" className="relative mx-auto w-fit touch-none select-none" onPointerMove={move} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
      <img src={src} alt="الاستمارة" className="block max-h-[60dvh] max-w-full rounded-lg outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10" draggable={false} />
      <div className="pointer-events-none absolute border-2 border-gold shadow-[0_0_0_9999px_oklch(0_0_0/0.45)]"
        style={{ left: `${value.x * 100}%`, top: `${value.y * 100}%`, width: `${value.w * 100}%`, height: `${value.h * 100}%` }} />
      {handle('tl')}{handle('tr')}{handle('bl')}{handle('br')}
    </div>
  );
}
