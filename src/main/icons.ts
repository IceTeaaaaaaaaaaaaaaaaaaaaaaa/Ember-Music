// Small antialiased icons drawn in code (taskbar thumbnail buttons, tray), so no image files are needed.
import { nativeImage, NativeImage } from "electron";

type Pt = [number, number];
type Shape = { poly: Pt[] } | { circle: [number, number, number]; hole?: number };

function inside(shape: Shape, x: number, y: number): boolean {
  if ("circle" in shape) {
    const [cx, cy, r] = shape.circle;
    const d = Math.hypot(x - cx, y - cy);
    return d <= r && (!shape.hole || d >= shape.hole);
  }
  const p = shape.poly;
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  }
  return c;
}

/** Shapes are in a 0..16 box; rendered at `size` px with 4×4 supersampling. */
function raster(shapes: { shape: Shape; color: [number, number, number] }[], size: number): NativeImage {
  const buf = Buffer.alloc(size * size * 4);
  const s = 16 / size;
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let sy = 0; sy < 4; sy++)
        for (let sx = 0; sx < 4; sx++) {
          const x = (px + (sx + 0.5) / 4) * s;
          const y = (py + (sy + 0.5) / 4) * s;
          for (let k = shapes.length - 1; k >= 0; k--) {
            if (inside(shapes[k].shape, x, y)) {
              const c = shapes[k].color;
              r += c[0];
              g += c[1];
              b += c[2];
              a += 1;
              break;
            }
          }
        }
      const o = (py * size + px) * 4;
      if (a) {
        // BGRA, premultiplied
        const al = a / 16;
        buf[o] = Math.round((b / a) * al);
        buf[o + 1] = Math.round((g / a) * al);
        buf[o + 2] = Math.round((r / a) * al);
        buf[o + 3] = Math.round(al * 255);
      }
    }
  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: size / 16 });
}

const W: [number, number, number] = [240, 240, 242];
const ORANGE: [number, number, number] = [255, 159, 10];
const YELLOW: [number, number, number] = [255, 214, 10];

export const icons = {
  play: () => raster([{ shape: { poly: [[4.5, 2.5], [13.5, 8], [4.5, 13.5]] }, color: W }], 32),
  pause: () =>
    raster(
      [
        { shape: { poly: [[3.5, 2.5], [6.5, 2.5], [6.5, 13.5], [3.5, 13.5]] }, color: W },
        { shape: { poly: [[9.5, 2.5], [12.5, 2.5], [12.5, 13.5], [9.5, 13.5]] }, color: W },
      ],
      32,
    ),
  next: () =>
    raster(
      [
        { shape: { poly: [[2.5, 3], [10, 8], [2.5, 13]] }, color: W },
        { shape: { poly: [[10.5, 3], [13, 3], [13, 13], [10.5, 13]] }, color: W },
      ],
      32,
    ),
  prev: () =>
    raster(
      [
        { shape: { poly: [[13.5, 3], [6, 8], [13.5, 13]] }, color: W },
        { shape: { poly: [[3, 3], [5.5, 3], [5.5, 13], [3, 13]] }, color: W },
      ],
      32,
    ),
  /** The tray mark: a small flame. */
  tray: () =>
    raster(
      [
        { shape: { poly: [[8, 0.8], [10.8, 4.5], [12.6, 7.6], [13, 10.4], [11.8, 13.4], [8, 15.2], [4.2, 13.4], [3, 10.4], [3.6, 7.4], [5.4, 4.8], [6.6, 6.8], [7.2, 3.6]] }, color: ORANGE },
        { shape: { poly: [[8, 7.6], [10, 10.2], [10.2, 12.4], [8, 14.4], [5.8, 12.4], [6.2, 10.2]] }, color: YELLOW },
      ],
      32,
    ),
};
