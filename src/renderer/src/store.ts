// Tiny global stores (useSyncExternalStore) for the player, time and app UI state.
import { useSyncExternalStore } from "react";
import type { Account, Item, PlayerState } from "../../core/types";

export function createStore<T extends object>(init: T) {
  let state = init;
  const listeners = new Set<() => void>();
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  return {
    get: () => state,
    set(patch: Partial<T> | ((s: T) => Partial<T>)) {
      state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
      listeners.forEach((l) => l());
    },
    subscribe,
    /** Select a primitive or an existing reference (never build new objects in `sel`). */
    use<U>(sel: (s: T) => U): U {
      return useSyncExternalStore(subscribe, () => sel(state));
    },
  };
}

export const EMPTY_PLAYER: PlayerState = {
  queue: [],
  index: -1,
  shuffle: false,
  repeat: "off",
  autoplay: true,
  playing: false,
  buffering: false,
  ad: false,
  position: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  liked: false,
  vocalReducer: false,
  source: "",
  ready: false,
  error: "",
  sleepAt: 0,
  sleepEnd: false,
};

export const playerStore = createStore<PlayerState>(EMPTY_PLAYER);

/** Position updates (4×/s) live apart from the rest so lists don't re-render with the clock. */
export const timeStore = createStore({ position: 0, duration: 0, playing: false, buffering: false, ad: false, at: 0 });

export type Route =
  | { name: "home" }
  | { name: "explore" }
  | { name: "library"; tab?: "playlists" | "albums" | "artists" | "songs" }
  | { name: "liked" }
  | { name: "history" }
  | { name: "stats" }
  | { name: "search"; q: string; filter?: string }
  | { name: "browse"; id: string; params?: string; title?: string };

export interface MenuItem {
  label?: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  checked?: boolean;
  hint?: string;
  submenu?: () => MenuItem[];
}

export interface Toast {
  id: number;
  text: string;
  kind: "ok" | "error" | "info";
  action?: { label: string; run: () => void };
}

export interface PublicConfig {
  appearance: { theme: "dark" | "light" | "system"; accent: string; artGlow: boolean; scene: string; glow: string; themeColors: boolean };
  volume: number;
  autoplay: boolean;
  trayOnClose: boolean;
  autoUpdate: boolean;
  mediaKeys: boolean;
  discord: { enabled: boolean; clientId: string };
  mcp: { enabled: boolean; port: number; token: string };
  karaoke: { vocalReducer: boolean; fontScale: number };
  sidebarCollapsed: boolean;
  eq: { preset: string; gains: number[] };
  notifications: boolean;
  openAtLogin: boolean;
}

export const appStore = createStore({
  history: [{ name: "home" } as Route],
  at: 0,
  nowPlaying: false,
  karaoke: false,
  panel: null as null | "queue" | "lyrics",
  palette: false,
  paletteQuery: "",
  settings: false as false | string,
  account: { signedIn: false } as Account,
  config: null as PublicConfig | null,
  liked: new Set<string>(),
  playlists: [] as Item[],
  toasts: [] as Toast[],
  menu: null as null | { x: number; y: number; items: MenuItem[] },
  dialog: null as null | { title: string; label: string; value: string; confirm: string; onSubmit: (v: string) => void },
  /** Dominant colors of the current album art: [r,g,b] triplets. */
  artColors: null as null | number[][],
  fullscreen: false,
  update: { state: "idle" } as { state: string; version?: string; percent?: number; error?: string; manual?: boolean },
  version: "",
  platform: "win32",
  refreshKey: 0,
});

export const route = () => {
  const s = appStore.get();
  return s.history[s.at];
};

export function nav(r: Route) {
  appStore.set((s) => {
    const cur = s.history[s.at];
    if (JSON.stringify(cur) === JSON.stringify(r)) return { nowPlaying: false };
    const history = [...s.history.slice(0, s.at + 1), r].slice(-60);
    return { history, at: history.length - 1, nowPlaying: false, karaoke: false };
  });
}

/** Replace the current route without adding history (e.g. typing in search). */
export function replaceRoute(r: Route) {
  appStore.set((s) => {
    const history = s.history.slice();
    history[s.at] = r;
    return { history };
  });
}

export const back = () => appStore.set((s) => ({ at: Math.max(0, s.at - 1), nowPlaying: false, karaoke: false }));
export const forward = () => appStore.set((s) => ({ at: Math.min(s.history.length - 1, s.at + 1), nowPlaying: false, karaoke: false }));

let toastId = 0;
export function toast(text: string, kind: Toast["kind"] = "ok", action?: Toast["action"]) {
  const id = ++toastId;
  appStore.set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind, action }] }));
  setTimeout(() => appStore.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === "error" ? 5200 : 2800);
}

export function openMenu(e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void }, items: MenuItem[]) {
  e.preventDefault?.();
  e.stopPropagation?.();
  appStore.set({ menu: { x: e.clientX, y: e.clientY, items } });
}
