import React, { useEffect, useRef } from 'react';

interface Snowflake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  swayOffset: number;
  icy: boolean;
}

export function AmbientBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let lastDraw = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const count = width < 768 ? 24 : 44;
    const flakes: Snowflake[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.28,
      vy: 0.35 + Math.random() * 0.55,
      size: 1.2 + Math.random() * 2.2,
      alpha: 0.16 + Math.random() * 0.32,
      swayOffset: Math.random() * Math.PI * 2,
      icy: idx % 3 === 0,
    }));

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      if (now - lastDraw < 33) return;
      lastDraw = now;

      ctx.clearRect(0, 0, width, height);
      const t = now * 0.0012;
      for (const f of flakes) {
        f.x += f.vx + Math.sin(t + f.swayOffset) * 0.18;
        f.y += f.vy;

        if (f.y > height + 10) {
          f.y = -10;
          f.x = Math.random() * width;
        }
        if (f.x < -10) f.x = width + 10;
        if (f.x > width + 10) f.x = -10;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
        ctx.fillStyle = f.icy
          ? `rgba(186, 230, 253, ${f.alpha})`
          : `rgba(255, 255, 255, ${f.alpha})`;
        ctx.fill();
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
    >
      <div
        className="absolute -top-40 left-1/5 w-[620px] h-[380px] rounded-full opacity-30 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(9,12,20,0) 72%)',
        }}
      />
      <div
        className="absolute top-1/3 -right-24 w-[520px] h-[400px] rounded-full opacity-25 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(16,185,129,0.18) 0%, rgba(9,12,20,0) 72%)',
        }}
      />
      <div
        className="absolute -bottom-32 left-1/3 w-[520px] h-[340px] rounded-full opacity-20 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(245,158,11,0.14) 0%, rgba(9,12,20,0) 72%)',
        }}
      />
      <canvas ref={canvasRef} className="w-full h-full block opacity-85" />
    </div>
  );
}
