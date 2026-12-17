// Settings and the last session, in <userData>/config.json.
import { app } from "electron";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { RepeatMode } from "../core/types.js";
import type { SavedSession } from "./player.js";

export interface Appearance {
  theme: "dark" | "light" | "system";
  accent: string;
  /** Tint the window glow with the playing album's colors. */
  artGlow: boolean;
  /** Background scene id, or "auto" for the season. */
  scene: string;
  /** Glow strength: soft, normal, strong or max. */
  glow: string;
  /** Let the background theme recolor the interface. */
  themeColors: boolean;
}

export interface Config {
  appearance: Appearance;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  autoplay: boolean;
  trayOnClose: boolean;
  autoUpdate: boolean;
  mediaKeys: boolean;
  discord: { enabled: boolean; clientId: string };
  mcp: { enabled: boolean; port: number; token: string };
  karaoke: { vocalReducer: boolean; fontScale: number };
  session?: SavedSession;
  sidebarCollapsed: boolean;
  /** Equalizer: preset name and gains in dB for 60 Hz, 230 Hz, 910 Hz, 3.6 kHz and 14 kHz. */
  eq: { preset: string; gains: number[] };
  /** Show a desktop notification when the song changes while the window is in the background. */
  notifications: boolean;
  openAtLogin: boolean;
}

const DEFAULTS: Config = {
  appearance: { theme: "dark", accent: "orange", artGlow: true, scene: "auto", glow: "strong", themeColors: true },
  volume: 0.8,
  shuffle: false,
  repeat: "off",
  autoplay: true,
  trayOnClose: true,
  autoUpdate: true,
  mediaKeys: true,
  discord: { enabled: false, clientId: "" },
  mcp: { enabled: true, port: 39461, token: "" },
  karaoke: { vocalReducer: false, fontScale: 1 },
  sidebarCollapsed: false,
  eq: { preset: "flat", gains: [0, 0, 0, 0, 0] },
  notifications: false,
  openAtLogin: false,
};

const file = () => path.join(app.getPath("userData"), "config.json");

export function loadConfig(): Config {
  let raw: Partial<Config> = {};
  try {
    raw = JSON.parse(readFileSync(file(), "utf8"));
  } catch {
    /* first run */
  }
  const c: Config = {
    ...DEFAULTS,
    ...raw,
    appearance: { ...DEFAULTS.appearance, ...raw.appearance },
    discord: { ...DEFAULTS.discord, ...raw.discord },
    mcp: { ...DEFAULTS.mcp, ...raw.mcp },
    karaoke: { ...DEFAULTS.karaoke, ...raw.karaoke },
    eq: { ...DEFAULTS.eq, ...raw.eq },
  };
  if (!c.mcp.token) c.mcp.token = crypto.randomBytes(12).toString("hex");
  return c;
}

let pending: NodeJS.Timeout | null = null;
export function saveConfig(c: Config, now = false) {
  const write = () => {
    pending = null;
    const tmp = file() + ".tmp";
    writeFileSync(tmp, JSON.stringify(c, null, 2));
    renameSync(tmp, file());
  };
  if (pending) clearTimeout(pending);
  if (now) write();
  else pending = setTimeout(write, 600);
}

/** Settings the renderer may see and change (not the saved session). */
export type PublicConfig = Omit<Config, "session">;
export function publicConfig(c: Config): PublicConfig {
  const { session: _s, ...rest } = c;
  return rest;
}
