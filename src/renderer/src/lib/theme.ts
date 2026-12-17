import { resolveScene, SCENE_UI } from "./scenes";
// Applies Appearance settings (light/dark, accent color) to the page.
export type ThemeMode = "dark" | "light" | "system";

export interface Accent {
  id: string;
  name: string;
  dark: string;
  light: string;
}

/** Apple system colors, in their dark- and light-mode variants. */
export const ACCENTS: Accent[] = [
  { id: "orange", name: "Orange", dark: "#ff9f0a", light: "#f08c00" },
  { id: "red", name: "Red", dark: "#ff453a", light: "#ff3b30" },
  { id: "pink", name: "Pink", dark: "#ff375f", light: "#ff2d55" },
  { id: "purple", name: "Purple", dark: "#bf5af2", light: "#af52de" },
  { id: "blue", name: "Blue", dark: "#0a84ff", light: "#007aff" },
  { id: "teal", name: "Teal", dark: "#40c8e0", light: "#20a4bc" },
  { id: "green", name: "Green", dark: "#30d158", light: "#28b446" },
  { id: "yellow", name: "Yellow", dark: "#ffd60a", light: "#e6b800" },
  { id: "graphite", name: "Graphite", dark: "#98989d", light: "#7c7c82" },
];

export interface Appearance {
  theme: ThemeMode;
  accent: string; // an ACCENTS id or a #rrggbb custom color
  artGlow: boolean;
  scene?: string;
  /** Let the background theme recolor the interface. */
  themeColors?: boolean;
  glow?: string;
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const luminance = ([r, g, b]: number[]) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

export function isLight(mode: ThemeMode): boolean {
  if (mode === "system") return window.matchMedia("(prefers-color-scheme: light)").matches;
  return mode === "light";
}

export function accentColor(accent: string, light: boolean): string {
  const preset = ACCENTS.find((a) => a.id === accent);
  if (preset) return light ? preset.light : preset.dark;
  return /^#[0-9a-f]{6}$/i.test(accent) ? accent : ACCENTS[0].dark;
}

export function applyAppearance(a: Appearance): boolean {
  const light = isLight(a.theme);
  const root = document.documentElement;
  root.classList.toggle("light", light);
  const ui = a.themeColors !== false ? SCENE_UI[resolveScene(a.scene ?? "auto")] : undefined;
  root.classList.toggle("themed", !!ui);
  if (ui) root.style.setProperty("--tint", ui.tint);
  else root.style.removeProperty("--tint");
  const base = rgb(ui ? ui.accent : accentColor(a.accent, light));
  const ink = luminance(base) > 0.4 ? mix(base, [0, 0, 0], 0.88) : [255, 255, 255];
  const vars: Record<string, string> = {
    "--accent": toHex(base),
    "--accent-rgb": base.join(", "),
    "--accent-ink": toHex(ink),
    "--accent-text": toHex(light ? mix(base, [0, 0, 0], 0.3) : mix(base, [255, 255, 255], 0.35)),
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  return light;
}
