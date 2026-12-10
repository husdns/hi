import { useEffect, useRef } from "react";

type Star = { x: number; y: number; z: number; r: number; tw: number; hue: number };
type Dust = { x: number; y: number; vx: number; vy: number; r: number; a: number; red: boolean };

/**
 * Full-screen interactive cosmos: parallax star layers, drifting particles that link into
 * faint constellations near the pointer, and occasional shooting stars. Pure canvas, DPR-capped.
 */
export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d", { alpha: true })!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1, raf = 0, last = performance.now();
    let stars: Star[] = [], dust: Dust[] = [];
    const pointer = { x: -9999, y: -9999, tx: 0, ty: 0, px: 0, py: 0 };
    let shooting: { x: number; y: number; vx: number; vy: number; life: number } | null = null;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + "px"; canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const area = w * h;
      stars = Array.from({ length: Math.min(700, Math.floor(area / 2600)) }, () => ({
        x: Math.random() * w, y: Math.random() * h, z: Math.random() ** 2,
        r: Math.random() * 1.1 + 0.2, tw: Math.random() * Math.PI * 2, hue: Math.random(),
      }));
      dust = Array.from({ length: Math.min(90, Math.floor(area / 16000)) }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.12, vy: (Math.random() - 0.5) * 0.12,
        r: Math.random() * 1.6 + 0.6, a: Math.random() * 0.5 + 0.25, red: Math.random() < 0.28,
      }));
    };

    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX; pointer.y = e.clientY;
      pointer.tx = (e.clientX / w - 0.5) * 2; pointer.ty = (e.clientY / h - 0.5) * 2;
    };
    const onLeave = () => { pointer.x = -9999; pointer.y = -9999; pointer.tx = 0; pointer.ty = 0; };

    const frame = (t: number) => {
      const dt = Math.min(50, t - last) / 16.67; last = t;
      pointer.px += (pointer.tx - pointer.px) * 0.04;
      pointer.py += (pointer.ty - pointer.py) * 0.04;
      const scroll = window.scrollY;
      ctx.clearRect(0, 0, w, h);

      for (const s of stars) {
        s.tw += 0.02 * dt;
        const depth = 0.15 + s.z * 0.85;
        let x = s.x - pointer.px * 18 * depth;
        let y = (s.y - scroll * 0.08 * depth - pointer.py * 18 * depth) % h;
        if (y < 0) y += h;
        x = ((x % w) + w) % w;
        const alpha = (0.35 + 0.65 * depth) * (0.65 + 0.35 * Math.sin(s.tw));
        ctx.fillStyle = s.hue > 0.93 ? `rgba(244,114,182,${alpha})` : s.hue > 0.82 ? `rgba(196,167,255,${alpha})` : `rgba(255,255,255,${alpha})`;
        ctx.beginPath(); ctx.arc(x, y, s.r * depth + 0.15, 0, Math.PI * 2); ctx.fill();
      }

      for (const d of dust) {
        d.x += d.vx * dt; d.y += d.vy * dt;
        const dx = d.x - pointer.x, dy = d.y - pointer.y, dist = Math.hypot(dx, dy);
        if (dist < 140 && dist > 0.1) { d.x += (dx / dist) * 0.6 * dt; d.y += (dy / dist) * 0.6 * dt; }
        if (d.x < -10) d.x = w + 10; if (d.x > w + 10) d.x = -10;
        if (d.y < -10) d.y = h + 10; if (d.y > h + 10) d.y = -10;
      }
      // constellation lines near the pointer
      for (let i = 0; i < dust.length; i++) {
        const a = dust[i];
        const pa = Math.hypot(a.x - pointer.x, a.y - pointer.y);
        if (pa > 260) continue;
        for (let j = i + 1; j < dust.length; j++) {
          const b = dust[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 120) {
            ctx.strokeStyle = `rgba(168,85,247,${(1 - d / 120) * (1 - pa / 260) * 0.5})`;
            ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      for (const d of dust) {
        const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r * 5);
        g.addColorStop(0, d.red ? `rgba(244,63,94,${d.a})` : `rgba(192,132,252,${d.a})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 5, 0, Math.PI * 2); ctx.fill();
      }

      if (!shooting && Math.random() < 0.0025 * dt) {
        shooting = { x: Math.random() * w * 0.8 + w * 0.2, y: Math.random() * h * 0.4, vx: -(6 + Math.random() * 5), vy: 2.5 + Math.random() * 2, life: 1 };
      }
      if (shooting) {
        const s = shooting;
        const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 14, s.y - s.vy * 14);
        g.addColorStop(0, `rgba(255,255,255,${s.life})`); g.addColorStop(1, "rgba(168,85,247,0)");
        ctx.strokeStyle = g; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 14, s.y - s.vy * 14); ctx.stroke();
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= 0.012 * dt;
        if (s.life <= 0 || s.x < -200 || s.y > h + 200) shooting = null;
      }
      if (!reduced) raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    const onVis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_70%_-10%,rgba(91,33,182,0.35),transparent_60%),radial-gradient(ellipse_60%_50%_at_10%_110%,rgba(127,29,29,0.35),transparent_60%),radial-gradient(ellipse_at_center,#0b0716,#05030a_70%)]" />
      <div className="absolute -top-1/4 left-1/2 h-[70vmax] w-[70vmax] -translate-x-1/2 animate-[spin_180s_linear_infinite] rounded-full bg-[conic-gradient(from_0deg,transparent,rgba(168,85,247,0.07),transparent_35%,rgba(185,28,60,0.06),transparent_70%)] blur-3xl" />
      <canvas ref={ref} className="absolute inset-0" />
    </div>
  );
}
