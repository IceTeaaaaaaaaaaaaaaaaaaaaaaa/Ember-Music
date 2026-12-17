// What the music engine (Music, Player) needs from the YouTube Music page that does the playing.
// Desktop: src/main/ytm.ts (a hidden Electron window). Android: mobile/src/bridge.ts (a hidden WebView).
import type { Account } from "./types.js";

export interface RawState {
  s: number;
  t: number;
  d: number;
  id: string;
  ad: boolean;
  paused: boolean;
  ps: string;
}

export interface YTEngine {
  account: Account;
  /** POST to an innertube endpoint and parse the JSON. */
  call<T = any>(endpoint: string, body: Record<string, unknown>, qs?: string): Promise<T>;
  load(videoId: string, start?: number, play?: boolean): Promise<void>;
  play(): Promise<unknown>;
  pause(): Promise<unknown>;
  seek(t: number): Promise<unknown>;
  setVolume(v: number, muted: boolean): Promise<unknown>;
  setKaraoke(on: boolean): Promise<boolean>;
  setEq(gains: number[]): Promise<boolean>;
  fade(to: number, secs: number): Promise<boolean>;
  state(): Promise<RawState | null>;
  levels(): Promise<number[] | null>;
}
