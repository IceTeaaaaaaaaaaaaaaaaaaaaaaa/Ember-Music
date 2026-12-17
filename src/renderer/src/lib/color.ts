// Picks the album art's dominant colors so the room can glow in them.
import { call } from "../api";

const cache = new Map<string, number[][]>();

export async function artColors(url: string): Promise<number[][] | null> {
  if (!url) return null;
  const hit = cache.get(url);
  if (hit) return hit;
  const data = await call<string>("art", url);
  if (!data) return null;
  const img = new Image();
  img.src = data;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, 32, 32);
  const px = g.getImageData(0, 0, 32, 32).data;
  // Bucket by hue; weigh by saturation and mid brightness so greys and black borders don't win.
  const buckets = new Map<number, { w: number; r: number; g: number; b: number }>();
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i],
      gg = px[i + 1],
      b = px[i + 2];
    const max = Math.max(r, gg, b),
      min = Math.min(r, gg, b);
    const l = (max + min) / 510;
    const s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
    if (l < 0.08 || l > 0.95) continue;
    let h = 0;
    if (max !== min) {
      if (max === r) h = ((gg - b) / (max - min) + 6) % 6;
      else if (max === gg) h = (b - r) / (max - min) + 2;
      else h = (r - gg) / (max - min) + 4;
    }
    const key = s < 0.15 ? -1 : Math.round(h * 2); // 12 hue buckets + grey
    const w = (s < 0.15 ? 0.15 : s) * (1 - Math.abs(l - 0.5));
    const e = buckets.get(key) ?? { w: 0, r: 0, g: 0, b: 0 };
    e.w += w;
    e.r += r * w;
    e.g += gg * w;
    e.b += b * w;
    buckets.set(key, e);
  }
  const ranked = [...buckets.values()].sort((a, b) => b.w - a.w).slice(0, 3);
  if (!ranked.length) return null;
  const out = ranked.map((e) => lift([e.r / e.w, e.g / e.w, e.b / e.w]));
  while (out.length < 3) out.push(out[0]);
  cache.set(url, out);
  return out;
}

/** Brighten and saturate a bit so it reads as light, not mud. */
function lift([r, g, b]: number[]): number[] {
  const max = Math.max(r, g, b) || 1;
  const k = Math.min(2.2, 235 / max);
  const avg = (r + g + b) / 3;
  return [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, (avg + (v - avg) * 1.25) * k))));
}
