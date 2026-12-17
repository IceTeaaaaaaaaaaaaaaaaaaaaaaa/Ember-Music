// Animated background themes drawn on one canvas behind the glass.
// Each scene draws a frame from (time, pointer, page seed); the glow blobs
// stay in CSS underneath and take the scene's colors.

export type SceneId =
  | "auto"
  | "glow"
  | "contours"
  | "embers"
  | "aurora"
  | "stars"
  | "rain"
  | "synthwave"
  | "winter"
  | "spring"
  | "summer"
  | "autumn"
  | "halloween";

export interface SceneInfo {
  id: SceneId;
  name: string;
  text: string;
  /** Glow colors (r,g,b) for the three light blobs; null keeps accent / album colors. */
  glow: [string, string, string] | null;
  seasonal?: boolean;
}

export const SCENES: SceneInfo[] = [
  { id: "auto", name: "Seasons", text: "Changes with the date: snow in winter, blossoms in spring, sun in summer, leaves in autumn, bats at Halloween.", glow: null },
  { id: "glow", name: "Glow", text: "Soft light drifting behind the glass.", glow: null },
  { id: "contours", name: "Contours", text: "Topographic lines that reshape on every page and bend toward the cursor.", glow: null },
  { id: "embers", name: "Embers", text: "Warm sparks rising from below.", glow: ["255,120,20", "255,70,30", "255,170,60"] },
  { id: "aurora", name: "Aurora", text: "Northern lights rolling across the night.", glow: ["40,220,160", "90,120,255", "170,80,255"] },
  { id: "stars", name: "Night sky", text: "Twinkling stars and the odd shooting star.", glow: ["70,90,200", "120,80,200", "40,60,140"] },
  { id: "rain", name: "Rain", text: "A rainy window for late-night listening.", glow: ["60,110,200", "40,80,160", "90,140,220"] },
  { id: "synthwave", name: "Synthwave", text: "Neon grid running toward a striped sun.", glow: ["255,60,170", "120,60,255", "255,140,40"] },
  { id: "winter", name: "Winter", text: "Snowfall, pines and a warm fire glow.", glow: ["120,170,255", "255,140,60", "170,200,255"], seasonal: true },
  { id: "spring", name: "Spring", text: "Cherry blossom petals on a fresh breeze.", glow: ["255,140,190", "120,220,140", "255,190,220"], seasonal: true },
  { id: "summer", name: "Summer", text: "Low sun, light rays and fireflies over the water.", glow: ["255,190,60", "40,200,220", "255,120,60"], seasonal: true },
  { id: "autumn", name: "Autumn", text: "Falling leaves in orange, red and gold.", glow: ["255,130,30", "200,60,30", "240,180,60"], seasonal: true },
  { id: "halloween", name: "Halloween", text: "A big moon, bats, fog and pumpkins.", glow: ["150,60,255", "255,110,0", "90,30,160"], seasonal: true },
];

/** The seasonal scene for a date (northern hemisphere). */
export function seasonFor(d = new Date()): SceneId {
  const m = d.getMonth();
  const day = d.getDate();
  if ((m === 9 && day >= 20) || (m === 10 && day <= 2)) return "halloween";
  if (m === 11 || m <= 1) return "winter";
  if (m <= 4) return "spring";
  if (m <= 7) return "summer";
  return "autumn";
}

export const resolveScene = (id: string): SceneId => (id === "auto" ? seasonFor() : ((SCENES.some((s) => s.id === id) ? id : "glow") as SceneId));

// ----------------------------------------------------------------- helpers
export interface Frame {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  t: number; // seconds
  dt: number;
  /** Pointer, smoothed, 0..1 of the window. */
  mx: number;
  my: number;
  /** -1..1 from the center, for parallax. */
  px: number;
  py: number;
  seed: number; // eased page seed
  /** The current page seed, not eased. */
  page: number;
  accent: string; // "r,g,b"
  light: boolean;
  /** Where the ground is: the top of the player bar, so scenery stays in view. */
  floor: number;
  /** One screen pixel, in drawing units (previews draw zoomed out). */
  unit: number;
}

export interface Scene {
  draw(f: Frame): void;
  fps?: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

// value noise, smooth enough for contours and fog
const P = new Uint8Array(512);
{
  const p = Array.from({ length: 256 }, (_, i) => i);
  let s = 1337;
  for (let i = 255; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h: number, x: number, y: number) => ((h & 1 ? -x : x) + (h & 2 ? -y : y)) * (h & 4 ? 0.7 : 1);
export function noise(x: number, y: number): number {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  x -= Math.floor(x);
  y -= Math.floor(y);
  const u = fade(x);
  const v = fade(y);
  const a = P[X] + Y;
  const b = P[X + 1] + Y;
  const l1 = grad(P[a], x, y) + u * (grad(P[b], x - 1, y) - grad(P[a], x, y));
  const l2 = grad(P[a + 1], x, y - 1) + u * (grad(P[b + 1], x - 1, y - 1) - grad(P[a + 1], x, y - 1));
  return l1 + v * (l2 - l1);
}

/** Particles that wrap around the screen; spawn() gives a fresh one. */
function field<T extends { x: number; y: number }>(count: (w: number, h: number) => number, spawn: (w: number, h: number, first: boolean) => T) {
  let list: T[] = [];
  let size = "";
  return (w: number, h: number) => {
    const key = `${Math.round(w / 80)}x${Math.round(h / 80)}`;
    if (key !== size) {
      size = key;
      const n = Math.round(count(w, h));
      list = Array.from({ length: n }, () => spawn(w, h, true));
    }
    return { list, respawn: (i: number) => (list[i] = spawn(w, h, false)) };
  };
}

const scale = (w: number, h: number) => Math.min(1.6, Math.max(0.2, (w * h) / (1100 * 800)));

// ----------------------------------------------------------------- contours
function contours(): Scene {
  const cell = 16;
  const levels = 13;
  // On a page change the old shape blends into the new one instead of sliding through the noise.
  let cur = NaN;
  let prev = 0;
  let mix = 1;
  const field = (x: number, y: number, off: number, t: number) =>
    noise(x + off, y - off * 0.6 + t * 0.012) * 0.75 + noise(x * 2.3 - off, y * 2.3 + t * 0.02) * 0.3;
  return {
    fps: 30,
    draw({ ctx, w, h, t, dt, mx, my, page, accent, light, unit }) {
      if (Number.isNaN(cur)) cur = page;
      if (page !== cur) {
        prev = cur;
        cur = page;
        mix = 0;
      }
      mix = Math.min(1, mix + dt / 1.3);
      const e = mix * mix * (3 - 2 * mix);
      const cols = Math.ceil(w / cell) + 1;
      const rows = Math.ceil(h / cell) + 1;
      const v = new Float32Array(cols * rows);
      const sx = 0.0016;
      const pxm = mx * w;
      const pym = my * h;
      const r2 = (Math.min(w, h) * 0.32) ** 2;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const x = i * cell;
          const y = j * cell;
          let n = field(x * sx, y * sx, cur * 7.3, t);
          if (e < 1) n = field(x * sx, y * sx, prev * 7.3, t) * (1 - e) + n * e;
          const dx = x - pxm;
          const dy = y - pym;
          n += 0.32 * Math.exp(-(dx * dx + dy * dy) / r2); // the cursor lifts a hill under it
          v[j * cols + i] = n;
        }
      ctx.lineWidth = 1.2 * unit;
      ctx.lineJoin = "round";
      for (let L = 0; L < levels; L++) {
        const iso = -0.55 + (L / (levels - 1)) * 1.25;
        const strong = L % 4 === 0;
        ctx.strokeStyle = light ? `rgba(0,0,0,${strong ? 0.16 : 0.08})` : strong ? `rgba(${accent},0.45)` : `rgba(255,255,255,${0.12 + (L / levels) * 0.1})`;
        ctx.beginPath();
        for (let j = 0; j < rows - 1; j++)
          for (let i = 0; i < cols - 1; i++) {
            const a = v[j * cols + i];
            const b = v[j * cols + i + 1];
            const c = v[(j + 1) * cols + i + 1];
            const d = v[(j + 1) * cols + i];
            const k = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
            if (k === 0 || k === 15) continue;
            const x = i * cell;
            const y = j * cell;
            const top = () => [x + cell * ((iso - a) / (b - a)), y] as const;
            const right = () => [x + cell, y + cell * ((iso - b) / (c - b))] as const;
            const bottom = () => [x + cell * ((iso - d) / (c - d)), y + cell] as const;
            const left = () => [x, y + cell * ((iso - a) / (d - a))] as const;
            const seg = (p: readonly [number, number], q: readonly [number, number]) => {
              ctx.moveTo(p[0], p[1]);
              ctx.lineTo(q[0], q[1]);
            };
            switch (k) {
              case 1: case 14: seg(left(), bottom()); break;
              case 2: case 13: seg(bottom(), right()); break;
              case 3: case 12: seg(left(), right()); break;
              case 4: case 11: seg(top(), right()); break;
              case 5: seg(left(), top()); seg(bottom(), right()); break;
              case 6: case 9: seg(top(), bottom()); break;
              case 7: case 8: seg(left(), top()); break;
              case 10: seg(top(), right()); seg(left(), bottom()); break;
            }
          }
        ctx.stroke();
      }
    },
  };
}

// ----------------------------------------------------------------- embers
function embers(): Scene {
  const get = field(
    (w, h) => 90 * scale(w, h),
    (w, h, first) => ({ x: rand(0, w), y: first ? rand(0, h) : h + 10, r: rand(0.6, 2.6), v: rand(18, 60), ph: rand(0, 6.3), life: rand(0.4, 1) }),
  );
  return {
    draw({ ctx, w, h, t, dt, px }) {
      const { list, respawn } = get(w, h);
      ctx.globalCompositeOperation = "lighter";
      list.forEach((p, i) => {
        p.y -= p.v * dt;
        p.x += (Math.sin(t * 0.8 + p.ph) * 12 - px * 20) * dt;
        if (p.y < -10) return respawn(i);
        const k = Math.min(1, p.y / h) * p.life;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 5);
        g.addColorStop(0, `rgba(255,${160 + p.r * 30},80,${0.9 * k})`);
        g.addColorStop(1, "rgba(255,80,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(p.x - p.r * 5, p.y - p.r * 5, p.r * 10, p.r * 10);
      });
      ctx.globalCompositeOperation = "source-over";
    },
  };
}

// ----------------------------------------------------------------- aurora
function aurora(): Scene {
  return {
    fps: 30,
    draw({ ctx, w, h, t, px, py }) {
      ctx.globalCompositeOperation = "lighter";
      const bands: [string, number, number][] = [
        ["40,240,170", 0.26, 0],
        ["80,140,255", 0.36, 2.1],
        ["190,90,255", 0.18, 4.2],
      ];
      for (const [c, yb, o] of bands) {
        const base = h * yb + py * 18;
        for (let x = -20; x < w + 20; x += 6) {
          const n = noise(x * 0.0024 + o + px * 0.3, t * 0.08 + o);
          const y = base + n * h * 0.16 + Math.sin(x * 0.004 + t * 0.3 + o) * 22;
          const len = h * (0.16 + 0.12 * (noise(x * 0.01 + o, t * 0.2) + 0.5));
          const a = 0.05 + 0.07 * Math.max(0, noise(x * 0.006 - t * 0.15, o) + 0.4);
          const g = ctx.createLinearGradient(0, y - len, 0, y + 20);
          g.addColorStop(0, `rgba(${c},0)`);
          g.addColorStop(0.8, `rgba(${c},${a})`);
          g.addColorStop(1, `rgba(${c},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x, y - len, 7, len + 20);
        }
      }
      ctx.globalCompositeOperation = "source-over";
      drawStars(ctx, w, h * 0.7, t, 0.5);
    },
  };
}

// ----------------------------------------------------------------- stars
const starCache = new Map<string, { x: number; y: number; r: number; ph: number }[]>();
function drawStars(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, alpha: number, px = 0, py = 0) {
  const key = `${Math.round(w / 100)}x${Math.round(h / 100)}`;
  let s = starCache.get(key);
  if (!s) {
    s = Array.from({ length: Math.round(220 * scale(w, h)) }, () => ({ x: rand(0, w), y: rand(0, h), r: Math.random() ** 3 * 1.6 + 0.3, ph: rand(0, 6.3) }));
    starCache.set(key, s);
  }
  for (const st of s) {
    const a = alpha * (0.45 + 0.55 * Math.sin(t * (0.6 + st.r) + st.ph) ** 2);
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.arc(st.x - px * st.r * 8, st.y - py * st.r * 8, st.r, 0, 6.29);
    ctx.fill();
  }
}

function stars(): Scene {
  let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
  return {
    draw({ ctx, w, h, t, dt, px, py }) {
      drawStars(ctx, w, h, t, 0.9, px, py);
      if (!shoot && Math.random() < dt * 0.12) shoot = { x: rand(w * 0.2, w), y: rand(0, h * 0.4), vx: -rand(500, 800), vy: rand(150, 300), life: 1 };
      if (shoot) {
        const s = shoot;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt * 1.2;
        const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.18, s.y - s.vy * 0.18);
        g.addColorStop(0, `rgba(255,255,255,${s.life})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.18, s.y - s.vy * 0.18);
        ctx.stroke();
        if (s.life <= 0) shoot = null;
      }
    },
  };
}

// ----------------------------------------------------------------- rain
function rain(): Scene {
  const get = field(
    (w, h) => 260 * scale(w, h),
    (w, h, first) => ({ x: rand(-50, w + 50), y: first ? rand(-h, h) : rand(-200, -10), l: rand(10, 26), v: rand(700, 1100), a: rand(0.06, 0.2) }),
  );
  const drops = field(
    (w, h) => 70 * scale(w, h),
    (w, h) => ({ x: rand(0, w), y: rand(0, h), r: rand(1.5, 4), age: rand(0, 6), slide: Math.random() < 0.3 ? rand(20, 60) : 0 }),
  );
  return {
    draw({ ctx, w, h, dt, px }) {
      const lean = 0.12 + px * 0.08;
      const { list, respawn } = get(w, h);
      ctx.lineWidth = 1;
      list.forEach((p, i) => {
        p.y += p.v * dt;
        p.x += p.v * lean * dt;
        if (p.y > h + 20) return respawn(i);
        ctx.strokeStyle = `rgba(180,210,255,${p.a})`;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.l * lean, p.y - p.l);
        ctx.stroke();
      });
      // drops on the glass
      const d = drops(w, h);
      d.list.forEach((p, i) => {
        p.age += dt;
        p.y += p.slide * dt;
        if (p.age > 8 || p.y > h) return d.respawn(i);
        const a = Math.min(1, p.age) * Math.min(1, 8 - p.age) * 0.22;
        const g = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, 0, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(1, `rgba(150,190,255,${a * 0.3})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.29);
        ctx.fill();
      });
    },
  };
}

// ----------------------------------------------------------------- synthwave
function synthwave(): Scene {
  return {
    draw({ ctx, w, h, t, px, floor }) {
      const hz = floor * 0.66;
      const cx = w / 2 + px * 40;
      // sun
      const R = Math.min(w, h) * 0.15;
      const sg = ctx.createLinearGradient(0, hz - R * 1.6, 0, hz);
      sg.addColorStop(0, "rgba(255,210,80,0.38)");
      sg.addColorStop(1, "rgba(255,40,140,0.32)");
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, hz - R * 0.35, R, 0, 6.29);
      ctx.clip();
      ctx.fillStyle = sg;
      ctx.fillRect(cx - R, hz - R * 1.6, R * 2, R * 2);
      ctx.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 7; i++) {
        const y = hz - R * 0.35 + i * R * 0.13;
        ctx.fillRect(cx - R, y, R * 2, 2 + i * 1.4);
      }
      ctx.restore();
      // floor
      const fg = ctx.createLinearGradient(0, hz, 0, h);
      fg.addColorStop(0, "rgba(40,0,60,0.6)");
      fg.addColorStop(1, "rgba(10,0,20,0.2)");
      ctx.fillStyle = fg;
      ctx.fillRect(0, hz, w, h - hz);
      ctx.strokeStyle = "rgba(255,60,200,0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = -24; i <= 24; i++) {
        ctx.moveTo(cx + i * 12, hz);
        ctx.lineTo(cx + i * w * 0.09 - px * i * 6, h);
      }
      const sp = (t * 0.35) % 1;
      for (let i = 0; i < 14; i++) {
        const z = (i + sp) / 14;
        const y = hz + (h - hz) * z * z;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,120,220,0.6)";
      ctx.beginPath();
      ctx.moveTo(0, hz);
      ctx.lineTo(w, hz);
      ctx.stroke();
      drawStars(ctx, w, hz * 0.8, t, 0.5, px, 0);
    },
  };
}

// ----------------------------------------------------------------- winter
function pine(ctx: CanvasRenderingContext2D, x: number, base: number, s: number, fill: string, snow: string) {
  ctx.fillStyle = fill;
  ctx.fillRect(x - s * 0.06, base - s * 0.18, s * 0.12, s * 0.2);
  for (let k = 0; k < 4; k++) {
    const y = base - s * 0.15 - k * s * 0.2;
    const wd = s * (0.42 - k * 0.08);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x - wd, y);
    ctx.lineTo(x, y - s * 0.38);
    ctx.lineTo(x + wd, y);
    ctx.fill();
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(x - wd * 0.45, y - s * 0.2);
    ctx.lineTo(x, y - s * 0.38);
    ctx.lineTo(x + wd * 0.45, y - s * 0.2);
    ctx.quadraticCurveTo(x, y - s * 0.26, x - wd * 0.45, y - s * 0.2);
    ctx.fill();
  }
}

function winter(): Scene {
  const get = field(
    (w, h) => 240 * scale(w, h),
    (w, h, first) => ({ x: rand(0, w), y: first ? rand(0, h) : -10, r: Math.random() ** 2 * 3 + 0.6, v: rand(20, 55), ph: rand(0, 6.3) }),
  );
  let trees: { x: number; s: number; far: boolean }[] = [];
  let tw = 0;
  return {
    draw({ ctx, w, h, t, dt, px, py, mx, my, floor }) {
      if (tw !== w) {
        tw = w;
        trees = [];
        for (let x = -20; x < w + 40; x += rand(40, 90)) trees.push({ x, s: rand(70, 130), far: true });
        for (let x = 0; x < w + 40; x += rand(140, 300)) if (Math.random() < 0.6) trees.push({ x, s: rand(130, 210), far: false });
      }
      // a warm fire glow bottom-left, a cold moon top-right
      const fire = ctx.createRadialGradient(w * 0.15, h, 0, w * 0.15, h, h * 0.7);
      fire.addColorStop(0, `rgba(255,140,50,${0.18 + 0.04 * Math.sin(t * 6) * Math.sin(t * 2.3)})`);
      fire.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = fire;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(230,240,255,0.5)";
      ctx.beginPath();
      ctx.arc(w * 0.82 - px * 10, h * 0.16 - py * 10, 26, 0, 6.29);
      ctx.fill();
      const mg = ctx.createRadialGradient(w * 0.82, h * 0.16, 20, w * 0.82, h * 0.16, 160);
      mg.addColorStop(0, "rgba(200,220,255,0.15)");
      mg.addColorStop(1, "rgba(200,220,255,0)");
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, w, h);
      // hills and pines
      const ground = floor - 26;
      for (const tr of trees.filter((q) => q.far)) pine(ctx, tr.x - px * 8, ground - 6, tr.s * 0.7, "rgba(20,30,50,0.85)", "rgba(220,230,255,0.35)");
      ctx.fillStyle = "rgba(225,235,255,0.16)";
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 20) ctx.lineTo(x, ground + Math.sin(x * 0.006) * 10 + Math.sin(x * 0.017) * 5);
      ctx.lineTo(w, h);
      ctx.fill();
      ctx.fillStyle = "rgba(225,235,255,0.22)";
      ctx.fillRect(0, floor, w, h - floor);
      for (const tr of trees.filter((q) => !q.far)) pine(ctx, tr.x - px * 22, floor + 6, tr.s, "rgba(8,14,26,0.95)", "rgba(235,242,255,0.55)");
      // snow, pushed away from the cursor
      const { list, respawn } = get(w, h);
      const cx = mx * w;
      const cy = my * h;
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      list.forEach((p, i) => {
        p.y += p.v * dt * (0.5 + p.r * 0.3);
        p.x += (Math.sin(t * 0.7 + p.ph) * 18 - px * 14 * p.r) * dt;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < 14000) {
          const f = (1 - d2 / 14000) * 90 * dt;
          p.x += (dx / Math.sqrt(d2 + 1)) * f;
          p.y += (dy / Math.sqrt(d2 + 1)) * f;
        }
        if (p.y > h + 5) return respawn(i);
        if (p.x < -5) p.x = w + 5;
        if (p.x > w + 5) p.x = -5;
        ctx.globalAlpha = 0.35 + p.r * 0.18;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.29);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    },
  };
}

// ----------------------------------------------------------------- falling shapes (petals, leaves)
type Flake = { x: number; y: number; s: number; v: number; rot: number; spin: number; ph: number; c: string; kind: number };
function faller(colors: string[], draw: (ctx: CanvasRenderingContext2D, p: Flake) => void, n = 60): (f: Frame) => void {
  const get = field<Flake>(
    (w, h) => n * scale(w, h),
    (w, h, first) => ({ x: rand(0, w), y: first ? rand(0, h) : -20, s: rand(5, 11), v: rand(25, 60), rot: rand(0, 6.3), spin: rand(-1.5, 1.5), ph: rand(0, 6.3), c: colors[Math.floor(Math.random() * colors.length)], kind: Math.floor(Math.random() * 3) }),
  );
  return ({ ctx, w, h, t, dt, px, mx, my }) => {
    const { list, respawn } = get(w, h);
    const cx = mx * w;
    const cy = my * h;
    list.forEach((p, i) => {
      p.y += p.v * dt;
      p.x += (Math.sin(t * 0.9 + p.ph) * 30 + 14 - px * 20) * dt;
      p.rot += p.spin * dt;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < 16000) {
        p.x += (dx / Math.sqrt(d2 + 1)) * (1 - d2 / 16000) * 110 * dt;
        p.spin += dt * 2;
      }
      if (p.y > h + 20 || p.x > w + 30) return respawn(i);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, 0.55 + 0.45 * Math.sin(t * 2 + p.ph));
      draw(ctx, p);
      ctx.restore();
    });
  };
}

function spring(): Scene {
  const petals = faller(["255,190,210", "255,160,195", "255,220,232", "250,140,180"], (ctx, p) => {
    ctx.fillStyle = `rgba(${p.c},0.75)`;
    ctx.beginPath();
    ctx.moveTo(0, -p.s);
    ctx.bezierCurveTo(p.s * 0.9, -p.s * 0.6, p.s * 0.6, p.s * 0.7, 0, p.s);
    ctx.bezierCurveTo(-p.s * 0.6, p.s * 0.7, -p.s * 0.9, -p.s * 0.6, 0, -p.s);
    ctx.fill();
  }, 70);
  return {
    draw(f) {
      const { ctx, w, h, px } = f;
      // a branch reaching in from the top left
      ctx.save();
      ctx.translate(-px * 12, 0);
      ctx.strokeStyle = "rgba(60,30,30,0.7)";
      ctx.lineCap = "round";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(-20, h * 0.08);
      ctx.bezierCurveTo(w * 0.12, h * 0.1, w * 0.2, h * 0.02, w * 0.32, h * 0.06);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, h * 0.08);
      ctx.quadraticCurveTo(w * 0.18, h * 0.16, w * 0.24, h * 0.18);
      ctx.stroke();
      const blooms = [
        [0.05, 0.08], [0.1, 0.1], [0.16, 0.06], [0.22, 0.05], [0.28, 0.06], [0.32, 0.06], [0.19, 0.15], [0.24, 0.18], [0.13, 0.09],
      ];
      for (const [bx, by] of blooms) {
        const x = bx * w;
        const y = by * h;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * 6.29;
          ctx.fillStyle = "rgba(255,180,205,0.8)";
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * 6, y + Math.sin(a) * 6, 6, 4, a, 0, 6.29);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(255,230,150,0.9)";
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, 6.29);
        ctx.fill();
      }
      ctx.restore();
      // grass along the bottom
      ctx.strokeStyle = "rgba(90,200,110,0.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x < w; x += 7) {
        const hh = 18 + 16 * (noise(x * 0.05, 3) + 0.5);
        const sway = Math.sin(f.t * 1.4 + x * 0.03) * 5 - px * 6;
        ctx.moveTo(x, f.floor + 4);
        ctx.quadraticCurveTo(x + sway * 0.5, f.floor - hh * 0.6, x + sway, f.floor - hh);
      }
      ctx.stroke();
      petals(f);
    },
  };
}

function autumn(): Scene {
  const leaves = faller(["230,110,30", "200,60,30", "240,170,40", "160,70,30", "250,140,40"], (ctx, p) => {
    ctx.fillStyle = `rgba(${p.c},0.85)`;
    ctx.beginPath();
    if (p.kind === 0) {
      // maple-ish
      for (let k = 0; k < 5; k++) {
        const a = -1.57 + (k - 2) * 0.62;
        const r = k === 2 ? p.s * 1.3 : p.s;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(a + 0.31) * r * 0.45, Math.sin(a + 0.31) * r * 0.45);
      }
      ctx.lineTo(0, p.s * 0.5);
    } else {
      ctx.moveTo(0, -p.s * 1.2);
      ctx.quadraticCurveTo(p.s, 0, 0, p.s * 1.2);
      ctx.quadraticCurveTo(-p.s, 0, 0, -p.s * 1.2);
    }
    ctx.fill();
    ctx.strokeStyle = "rgba(80,30,10,0.5)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -p.s);
    ctx.lineTo(0, p.s * 1.3);
    ctx.stroke();
  }, 55);
  return {
    draw(f) {
      const { ctx, w, h, t } = f;
      // low warm haze
      const g = ctx.createLinearGradient(0, h * 0.6, 0, h);
      g.addColorStop(0, "rgba(200,90,20,0)");
      g.addColorStop(1, "rgba(200,90,20,0.16)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // a pile of leaves along the bottom
      for (let x = 0; x < w; x += 14) {
        const y = f.floor - 4 - 8 * (noise(x * 0.04, t * 0.02) + 0.5);
        ctx.fillStyle = `rgba(${["200,80,30", "230,140,40", "150,60,25"][x % 3]},0.4)`;
        ctx.beginPath();
        ctx.ellipse(x, y, 10, 5, x, 0, 6.29);
        ctx.fill();
      }
      leaves(f);
    },
  };
}

// ----------------------------------------------------------------- summer
function summer(): Scene {
  const flies = field(
    (w, h) => 40 * scale(w, h),
    (w, h) => ({ x: rand(0, w), y: rand(h * 0.3, h * 0.85), ph: rand(0, 6.3), sp: rand(0.3, 0.9) }),
  );
  return {
    draw({ ctx, w, h, t, px, py, floor }) {
      const sx = w * 0.72 - px * 30;
      const sy = h * 0.22 - py * 20;
      // rays
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(t * 0.02);
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 14; i++) {
        ctx.rotate((Math.PI * 2) / 14);
        const g = ctx.createLinearGradient(0, 0, Math.max(w, h), 0);
        g.addColorStop(0, "rgba(255,210,120,0.1)");
        g.addColorStop(1, "rgba(255,210,120,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.max(w, h), -40);
        ctx.lineTo(Math.max(w, h), 40);
        ctx.fill();
      }
      ctx.restore();
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, 90);
      sg.addColorStop(0, "rgba(255,240,190,0.75)");
      sg.addColorStop(0.45, "rgba(255,190,80,0.45)");
      sg.addColorStop(1, "rgba(255,150,50,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(sx - 90, sy - 90, 180, 180);
      // the sea with glints
      const sea = floor - Math.min(90, floor * 0.12);
      ctx.fillStyle = "rgba(20,120,160,0.22)";
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 10) ctx.lineTo(x, sea + Math.sin(x * 0.02 + t * 1.2) * 4 + Math.sin(x * 0.007 - t * 0.6) * 6);
      ctx.lineTo(w, h);
      ctx.fill();
      for (let i = 0; i < 40; i++) {
        const x = (sx + Math.sin(i * 12.9) * 160 + Math.sin(t + i) * 6) | 0;
        const y = sea + 8 + ((i * 37) % Math.max(10, h - sea - 8));
        const a = 0.4 * Math.max(0, Math.sin(t * 3 + i * 2.1));
        ctx.fillStyle = `rgba(255,230,160,${a})`;
        ctx.fillRect(x, y, 10 + (i % 4) * 4, 1.5);
      }
      // fireflies / pollen
      const { list } = flies(w, h);
      ctx.globalCompositeOperation = "lighter";
      for (const p of list) {
        const x = p.x + Math.sin(t * p.sp + p.ph) * 40;
        const y = p.y + Math.cos(t * p.sp * 1.3 + p.ph) * 26;
        const a = 0.5 + 0.5 * Math.sin(t * 2 + p.ph);
        const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
        g.addColorStop(0, `rgba(255,240,150,${0.8 * a})`);
        g.addColorStop(1, "rgba(255,220,100,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - 9, y - 9, 18, 18);
      }
      ctx.globalCompositeOperation = "source-over";
    },
  };
}

// ----------------------------------------------------------------- halloween
function bat(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flap: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const f = Math.sin(flap) * 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-6, -6 - f * 6, -14, -2 - f * 8);
  ctx.quadraticCurveTo(-11, 1, -9, 3);
  ctx.quadraticCurveTo(-6, 1, -4, 4);
  ctx.quadraticCurveTo(-2, 2, 0, 3);
  ctx.quadraticCurveTo(2, 2, 4, 4);
  ctx.quadraticCurveTo(6, 1, 9, 3);
  ctx.quadraticCurveTo(11, 1, 14, -2 - f * 8);
  ctx.quadraticCurveTo(6, -6 - f * 6, 0, 0);
  ctx.fill();
  ctx.restore();
}

function halloween(): Scene {
  const bats = field(
    (w, h) => 9 * Math.max(0.6, scale(w, h)),
    (w, h) => ({ x: rand(-100, w), y: rand(h * 0.05, h * 0.5), s: rand(0.8, 1.8), v: rand(40, 90), ph: rand(0, 6.3) }),
  );
  let pumpkins: { x: number; s: number }[] = [];
  let pw = 0;
  return {
    draw({ ctx, w, h, t, dt, px, py, mx, my, floor }) {
      if (pw !== w) {
        pw = w;
        pumpkins = [];
        for (let x = rand(30, 120); x < w; x += rand(160, 380)) pumpkins.push({ x, s: rand(16, 30) });
      }
      // moon
      const mxp = w * 0.78 - px * 12;
      const myp = h * 0.2 - py * 12;
      const mg = ctx.createRadialGradient(mxp, myp, 40, mxp, myp, 220);
      mg.addColorStop(0, "rgba(255,170,80,0.22)");
      mg.addColorStop(1, "rgba(255,120,0,0)");
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255,220,170,0.7)";
      ctx.beginPath();
      ctx.arc(mxp, myp, 52, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = "rgba(200,150,110,0.25)";
      for (const [a, b, r] of [[-14, -10, 9], [12, 8, 12], [-4, 20, 6]]) {
        ctx.beginPath();
        ctx.arc(mxp + a, myp + b, r, 0, 6.29);
        ctx.fill();
      }
      // bats, they scatter from the cursor
      const { list, respawn } = bats(w, h);
      ctx.fillStyle = "rgba(10,5,15,0.9)";
      list.forEach((b, i) => {
        b.x += b.v * dt;
        b.y += Math.sin(t * 2 + b.ph) * 20 * dt;
        const dx = b.x - mx * w;
        const dy = b.y - my * h;
        const d2 = dx * dx + dy * dy;
        if (d2 < 30000) {
          b.x += (dx / Math.sqrt(d2 + 1)) * 160 * dt;
          b.y += (dy / Math.sqrt(d2 + 1)) * 160 * dt;
        }
        if (b.x > w + 60) {
          respawn(i);
          list[i].x = -60;
          return;
        }
        bat(ctx, b.x, b.y, b.s, t * 14 + b.ph);
      });
      // fog
      for (let k = 0; k < 3; k++) {
        const y = floor - 110 + k * 40;
        ctx.fillStyle = `rgba(160,120,200,${0.05 + k * 0.02})`;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 24) ctx.lineTo(x, y + noise(x * 0.004 + t * 0.05 * (k + 1), k * 3) * 60);
        ctx.lineTo(w, h);
        ctx.fill();
      }
      // pumpkins with flickering faces
      for (const p of pumpkins) {
        const x = p.x - px * 16;
        const y = floor - p.s * 0.75;
        ctx.fillStyle = "rgba(230,110,20,0.85)";
        for (const o of [-0.45, 0.45, 0]) {
          ctx.beginPath();
          ctx.ellipse(x + o * p.s, y, p.s * 0.6, p.s * 0.75, 0, 0, 6.29);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(60,90,30,0.9)";
        ctx.fillRect(x - 2, y - p.s * 0.95, 4, p.s * 0.3);
        const fl = 0.7 + 0.3 * Math.sin(t * 9 + p.x) * Math.sin(t * 5.3);
        ctx.fillStyle = `rgba(255,230,120,${fl})`;
        ctx.beginPath();
        ctx.moveTo(x - p.s * 0.4, y - p.s * 0.2);
        ctx.lineTo(x - p.s * 0.2, y - p.s * 0.45);
        ctx.lineTo(x - p.s * 0.05, y - p.s * 0.2);
        ctx.moveTo(x + p.s * 0.4, y - p.s * 0.2);
        ctx.lineTo(x + p.s * 0.2, y - p.s * 0.45);
        ctx.lineTo(x + p.s * 0.05, y - p.s * 0.2);
        ctx.moveTo(x - p.s * 0.45, y + p.s * 0.1);
        ctx.quadraticCurveTo(x, y + p.s * 0.55, x + p.s * 0.45, y + p.s * 0.1);
        ctx.quadraticCurveTo(x, y + p.s * 0.3, x - p.s * 0.45, y + p.s * 0.1);
        ctx.fill();
      }
      // a web in the corner
      ctx.strokeStyle = "rgba(220,220,240,0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const R = 170;
      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * (Math.PI / 2);
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R);
      }
      for (let r = 30; r < R; r += 26) {
        for (let k = 0; k < 6; k++) {
          const a1 = (k / 6) * (Math.PI / 2);
          const a2 = ((k + 1) / 6) * (Math.PI / 2);
          ctx.moveTo(Math.cos(a1) * r, Math.sin(a1) * r);
          ctx.quadraticCurveTo(Math.cos((a1 + a2) / 2) * r * 0.86, Math.sin((a1 + a2) / 2) * r * 0.86, Math.cos(a2) * r, Math.sin(a2) * r);
        }
      }
      ctx.stroke();
    },
  };
}

export const makeScene: Partial<Record<SceneId, () => Scene>> = {
  contours,
  embers,
  aurora,
  stars,
  rain,
  synthwave,
  winter,
  spring,
  summer,
  autumn,
  halloween,
};

/** Interface colors for themes that have their own look: the accent, and a dark hue the glass takes on. */
export const SCENE_UI: Partial<Record<SceneId, { accent: string; tint: string }>> = {
  embers: { accent: "#ff7a1a", tint: "34,12,4" },
  aurora: { accent: "#3ee0a8", tint: "4,26,28" },
  stars: { accent: "#8fa8ff", tint: "8,12,34" },
  rain: { accent: "#6cb4ff", tint: "8,18,34" },
  synthwave: { accent: "#ff4fc8", tint: "30,6,40" },
  winter: { accent: "#8cc8ff", tint: "10,22,44" },
  spring: { accent: "#ff8fbf", tint: "34,14,26" },
  summer: { accent: "#ffb627", tint: "34,22,6" },
  autumn: { accent: "#ff8a2a", tint: "36,16,6" },
  halloween: { accent: "#ff7b00", tint: "26,8,40" },
};
