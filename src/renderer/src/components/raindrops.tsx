// Raindrops on the glass for the Rain theme: beads appear on the panels, grow, run down
// leaving a trail, swallow the beads they hit, and the pointer wipes them away.
import { useEffect, useRef } from "react";

type Drop = { x: number; y: number; r: number; vy: number; age: number; life: number; wob: number; gone: number };

export function PanelRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let rects: { x: number; y: number; w: number; h: number; r: number }[] = [];
    const measure = () => {
      rects = [...document.querySelectorAll<HTMLElement>(".shell .panel, .shell .mobile-nav")]
        .map((el) => {
          const b = el.getBoundingClientRect();
          return { x: b.left, y: b.top, w: b.width, h: b.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 };
        })
        .filter((b) => b.w > 40 && b.h > 30);
    };
    measure();
    const inside = (x: number, y: number) => rects.some((b) => x > b.x + 3 && x < b.x + b.w - 3 && y > b.y + 3 && y < b.y + b.h - 3);

    const drops: Drop[] = [];
    const area = () => rects.reduce((s, b) => s + b.w * b.h, 0);
    const spawn = (x?: number, y?: number, r?: number) => {
      for (let tries = 0; tries < 6; tries++) {
        const b = rects[Math.floor(Math.random() * rects.length)];
        if (!b) return;
        const px = x ?? b.x + Math.random() * b.w;
        const py = y ?? b.y + Math.random() * b.h;
        if (!inside(px, py)) continue;
        drops.push({ x: px, y: py, r: r ?? 2 + Math.random() ** 2 * 9, vy: 0, age: 0, life: 14 + Math.random() * 20, wob: Math.random() * 6.3, gone: 0 });
        return;
      }
    };
    const max = () => Math.min(220, Math.round(area() / 9000));
    for (let i = 0; i < max() * 0.6; i++) spawn();

    const ptr = { x: -1e4, y: -1e4, speed: 0 };
    const move = (e: PointerEvent) => {
      ptr.speed = Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y);
      ptr.x = e.clientX;
      ptr.y = e.clientY;
    };
    window.addEventListener("pointermove", move, { passive: true });

    // one bead drawn once at high resolution, then stamped at any size
    const S = 64;
    const sprite = document.createElement("canvas");
    sprite.width = S * 2;
    sprite.height = S * 2.4;
    {
      const g = sprite.getContext("2d")!;
      const cx = S;
      const cy = S;
      const r = S * 0.9;
      g.fillStyle = "rgba(0,0,0,0.14)";
      g.beginPath();
      g.ellipse(cx + r * 0.12, cy + r * 0.95, r * 0.85, r * 0.3, 0, 0, 6.29);
      g.fill();
      const body = g.createLinearGradient(cx, cy - r, cx, cy + r);
      body.addColorStop(0, "rgba(0,0,0,0.32)");
      body.addColorStop(0.5, "rgba(255,255,255,0.05)");
      body.addColorStop(1, "rgba(255,255,255,0.32)");
      g.fillStyle = body;
      g.beginPath();
      g.arc(cx, cy, r, 0, 6.29);
      g.fill();
      g.strokeStyle = "rgba(255,255,255,0.28)";
      g.lineWidth = r * 0.12;
      g.beginPath();
      g.arc(cx, cy, r * 0.93, 0.12 * Math.PI, 0.88 * Math.PI);
      g.stroke();
      g.strokeStyle = "rgba(0,0,0,0.25)";
      g.lineWidth = r * 0.06;
      g.beginPath();
      g.arc(cx, cy, r * 0.97, 1.1 * Math.PI, 1.9 * Math.PI);
      g.stroke();
      g.fillStyle = "rgba(255,255,255,0.85)";
      g.beginPath();
      g.ellipse(cx - r * 0.35, cy - r * 0.42, r * 0.2, r * 0.13, -0.6, 0, 6.29);
      g.fill();
    }
    const bead = (d: Drop, a: number) => {
      const stretch = d.vy > 0 ? 1.25 : 1;
      const k = d.r / (S * 0.9);
      ctx.globalAlpha = a;
      ctx.drawImage(sprite, d.x - S * k, d.y - S * k * stretch, S * 2 * k, S * 2.4 * k * stretch);
    };

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let measuredAt = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc < 1 / 40 && !still) return;
      const fdt = Math.min(0.1, acc);
      acc = 0;
      if (now - measuredAt > 700) {
        measuredAt = now;
        measure();
      }
      // new beads land
      if (drops.length < max() && Math.random() < fdt * 14) spawn();
      ptr.speed *= 0.85;
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.age += fdt;
        if (d.gone > 0) {
          d.gone += fdt * 4;
          if (d.gone >= 1) drops.splice(i, 1);
          continue;
        }
        // the pointer wipes when it moves
        if (ptr.speed > 4 && Math.hypot(d.x - ptr.x, d.y - ptr.y) < 34) d.gone = 0.01;
        if (d.vy === 0) {
          d.r += fdt * 0.04 * Math.random();
          if (d.r > 7 && Math.random() < fdt * 0.3) d.vy = 12;
          if (d.age > d.life && d.r < 4) d.gone = 0.01;
        } else {
          d.vy = Math.min(220, d.vy + fdt * (40 + d.r * 22));
          const oy = d.y;
          d.y += d.vy * fdt;
          d.x += Math.sin(d.y * 0.05 + d.wob) * 0.25;
          d.r -= fdt * 0.25;
          // a trail of tiny beads
          if (Math.random() < (d.y - oy) * 0.035) drops.push({ x: d.x + (Math.random() - 0.5) * d.r, y: oy - d.r * 1.6, r: 1.4 + Math.random() * d.r * 0.3, vy: 0, age: 0, life: 6 + Math.random() * 8, wob: 0, gone: 0 });
          // swallow beads in the way
          for (let j = drops.length - 1; j >= 0; j--) {
            const o = drops[j];
            if (o === d || o.vy !== 0 || o.gone) continue;
            if (Math.abs(o.x - d.x) < d.r + o.r && Math.abs(o.y - d.y) < d.r + o.r) {
              d.r = Math.min(11, Math.sqrt(d.r * d.r + o.r * o.r * 0.6));
              o.gone = 1;
            }
          }
          if (!inside(d.x, d.y + d.r) || d.r < 1) d.gone = 0.01;
        }
      }
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.beginPath();
      for (const b of rects) ctx.roundRect(b.x, b.y, b.w, b.h, b.r);
      ctx.clip();
      for (const d of drops) {
        const a = Math.min(1, d.age * 3) * (1 - Math.min(1, d.gone));
        if (a > 0.01) bead(d, a);
      }
      ctx.globalAlpha = 1;
      ctx.restore();
      if (still) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(loop);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);
  return <canvas ref={ref} className="panel-rain" aria-hidden />;
}
