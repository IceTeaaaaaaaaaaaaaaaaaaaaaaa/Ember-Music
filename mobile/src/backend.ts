// The phone app's "main process": the same Music and Player engine as desktop, running in the app's
// own WebView and talking to YouTube Music through the native bridge. It installs window.ember with
// the same call/on interface the desktop preload provides, so the React UI runs unchanged.
import type { PublicConfig } from "../../src/main/config";
import type { SavedSession } from "../../src/main/player";
import { Music } from "../../src/main/music";
import { Player } from "../../src/main/player";
import { addPlay, summarize, type Play } from "../../src/core/stats";
import type { Track } from "../../src/core/types";
import { AndroidYT, YTBridge } from "./bridge";

type Cfg = PublicConfig & { session?: SavedSession };
const DEFAULTS: Cfg = {
  appearance: { theme: "dark", accent: "orange", artGlow: true, scene: "auto", glow: "strong", themeColors: true },
  volume: 1,
  shuffle: false,
  repeat: "off",
  autoplay: true,
  trayOnClose: true,
  autoUpdate: true,
  mediaKeys: true,
  discord: { enabled: false, clientId: "" },
  mcp: { enabled: false, port: 0, token: "" },
  karaoke: { vocalReducer: false, fontScale: 1 },
  sidebarCollapsed: false,
  eq: { preset: "flat", gains: [0, 0, 0, 0, 0] },
  notifications: false,
  openAtLogin: false,
};

const load = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
};
let config: Cfg = load("ember.config", DEFAULTS);
config.eq = { ...DEFAULTS.eq, ...config.eq };
config.appearance = { ...DEFAULTS.appearance, ...config.appearance };
const saveConfig = () => localStorage.setItem("ember.config", JSON.stringify(config));
const publicConfig = (): PublicConfig => {
  const { session: _s, ...rest } = config;
  return rest;
};

let plays: Play[] = [];
try {
  plays = JSON.parse(localStorage.getItem("ember.stats") || "[]");
} catch {
  plays = [];
}
let statsTimer = 0;
const saveStats = (now = false) => {
  const write = () => {
    statsTimer = 0;
    localStorage.setItem("ember.stats", JSON.stringify(plays));
  };
  if (now) return write();
  if (!statsTimer) statsTimer = window.setTimeout(write, 15000);
};

// ---------- events to the UI ----------
const listeners = new Map<string, Set<(p: unknown) => void>>();
function broadcast(channel: string, payload: unknown) {
  for (const cb of listeners.get(channel) ?? []) cb(payload);
}

const yt = new AndroidYT((a) => {
  broadcast("account", a);
  if (a.signedIn) void music.loadLikedIds();
});
const music = new Music(yt);

let lastMedia = "";
function updateMedia() {
  const t = player.current;
  if (!t) {
    if (lastMedia) void YTBridge.clearMedia().catch(() => {});
    lastMedia = "";
    return;
  }
  const s = player.state;
  const key = `${t.id}|${s.playing}|${Math.round(s.duration)}|${Math.round(s.position / 10)}`;
  if (key === lastMedia) return;
  lastMedia = key;
  void YTBridge.setMedia({ title: t.title, artist: t.artists.map((a) => a.name).join(", ") || t.subtitle || "", art: t.thumb || "", playing: s.playing, position: s.position, duration: s.duration }).catch(() => {});
}

const player = new Player(
  yt,
  music,
  (full, s) => {
    if (full) {
      broadcast("player", s);
      saveSessionSoon();
    } else broadcast("time", { position: s.position, duration: s.duration, playing: s.playing, buffering: s.buffering, ad: s.ad });
    updateMedia();
  },
  () => {},
);
player.onListen = (t, secs, session) => {
  addPlay(plays, t, secs, session);
  saveStats();
};

let sessionTimer = 0;
function saveSessionSoon() {
  if (sessionTimer) return;
  sessionTimer = window.setTimeout(() => {
    sessionTimer = 0;
    config.session = player.saved();
    config.volume = player.state.volume;
    config.shuffle = player.state.shuffle;
    config.repeat = player.state.repeat;
    config.autoplay = player.state.autoplay;
    saveConfig();
  }, 3000);
}

/** Album art as a data URL, for the glow colors; empty when the image server refuses. */
async function artData(url: string): Promise<string> {
  try {
    const r = await fetch(url);
    const b = await r.blob();
    return await new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => res("");
      fr.readAsDataURL(b);
    });
  } catch {
    return "";
  }
}

type Fn = (...args: any[]) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
const api: Record<string, Fn> = {
  home: () => music.home(),
  browse: (id: string, params?: string) => music.browse(id, params),
  playlist: (id: string) => (id === "VLLM" ? music.likedSongs() : music.fullPlaylist(id, 1500)),
  more: (token: string) => music.more(token),
  search: (q: string, filter?: string) => music.search(q, filter),
  suggest: (q: string) => music.suggest(q),
  lyrics: (t: Track) => music.lyrics(t),
  account: () => yt.account,
  signIn: () => yt.signIn(),
  signOut: () => yt.signOut(),
  likedIds: () => [...music.likedIds],
  like: async (id: string, on: boolean) => {
    await music.like(id, on);
    if (player.current?.id === id) {
      player.state.liked = on;
      broadcast("player", player.state);
    }
    return [...music.likedIds];
  },
  dislike: (id: string) => music.dislike(id),
  playlists: (force?: boolean) => music.libraryPlaylists(!!force),
  createPlaylist: (title: string, ids: string[]) => music.createPlaylist(title, ids),
  addToPlaylist: (pid: string, ids: string[]) => music.addToPlaylist(pid, ids),
  removeFromPlaylist: (pid: string, tracks: { id: string; setVideoId?: string }[]) => music.removeFromPlaylist(pid, tracks),
  renamePlaylist: (pid: string, name: string) => music.renamePlaylist(pid, name),
  deletePlaylist: (pid: string) => music.deletePlaylist(pid),
  savePlaylist: (pid: string, on: boolean) => music.savePlaylist(pid, on),
  subscribe: (cid: string, on: boolean) => music.subscribe(cid, on),
  radioFor: (videoId: string) => music.next({ videoId, radio: true }).then((n) => n.tracks),
  art: (url: string) => artData(url),

  state: () => player.state,
  playList: (tracks: Track[], index: number, source: string, shuffle?: boolean) => player.playList(tracks, index, source, { shuffle }),
  playRadio: (t: Track, source?: string) => player.playRadio(t, source),
  playPlaylistId: (pid: string, source: string, shuffle?: boolean) => player.playPlaylistId(pid, source, { shuffle }),
  toggle: () => player.toggle(),
  play: () => player.play(),
  pause: () => player.pause(),
  next: () => player.next(),
  prev: () => player.prev(),
  seek: (t: number) => player.seek(t),
  volume: (v: number) => player.setVolume(v),
  mute: (m: boolean) => player.setMuted(m),
  shuffle: (on: boolean) => player.setShuffle(on),
  repeat: () => player.cycleRepeat(),
  autoplay: (on: boolean) => player.setAutoplay(on),
  jump: (i: number) => player.jump(i),
  addNext: (t: Track[]) => player.addNext(t),
  addToQueue: (t: Track[]) => player.addToQueue(t),
  removeAt: (i: number) => player.removeAt(i),
  move: (a: number, b: number) => player.move(a, b),
  clearUpcoming: () => player.clearUpcoming(),
  toggleLike: () => player.toggleLike(),
  sleep: (v: number | "end") => player.setSleep(v),
  stats: (days?: number) => summarize(plays, days ?? 30, Date.now()),
  clearStats: () => {
    plays = [];
    saveStats(true);
  },
  vocal: (on: boolean) => {
    config.karaoke.vocalReducer = on;
    saveConfig();
    return player.setVocalReducer(on);
  },
  levels: () => yt.levels(),

  config: () => publicConfig(),
  setConfig: (patch: Partial<Cfg>) => {
    config = { ...config, ...patch, appearance: { ...config.appearance, ...patch.appearance }, karaoke: { ...config.karaoke, ...patch.karaoke } };
    saveConfig();
    if (patch.eq) void yt.setEq(config.eq.gains);
    broadcast("config", publicConfig());
    return publicConfig();
  },
  mcpInfo: () => ({ enabled: false, running: false, url: "", error: "", claudeCommand: "" }),
  discordStatus: () => "off",
  updateStatus: () => update,
  checkUpdate: () => checkUpdate(),
  installUpdate: () => {
    if (update.state === "available") window.open(update.url, "_system");
  },
  version: () => __APP_VERSION__,
  platform: () => "android",
  external: (url: string) => {
    if (/^https:\/\//.test(url)) window.open(url, "_system");
  },
  copy: (s: string) => navigator.clipboard?.writeText(String(s)),
  mini: () => false,
  showMain: () => {},
  fullscreen: () => false,
  closeWindow: () => {},
  debugPlayer: () => {},
};

declare const __APP_VERSION__: string;
declare const __REPO__: string;

// ---------- updates: the phone can't replace itself, so offer the new APK from the release ----------
type Update = { state: "idle" | "checking" | "none" } | { state: "available"; version: string; manual: boolean; url: string } | { state: "error"; error: string };
let update: Update = { state: "idle" };
const newer = (a: string, b: string) => {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};
async function checkUpdate(): Promise<Update> {
  update = { state: "checking" };
  broadcast("update", update);
  try {
    const r = await fetch(`https://api.github.com/repos/${__REPO__}/releases/latest`, { headers: { accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const rel = await r.json();
    const v = String(rel.tag_name || "").replace(/^v/, "");
    const apk = (rel.assets || []).find((a: { name: string }) => /\.apk$/i.test(a.name));
    update = v && newer(v, __APP_VERSION__) ? { state: "available", version: v, manual: true, url: apk?.browser_download_url || rel.html_url } : { state: "none" };
  } catch (e) {
    update = { state: "error", error: e instanceof Error ? e.message : String(e) };
  }
  broadcast("update", update);
  return update;
}

window.ember = {
  call: async (name: string, ...args: unknown[]) => {
    const fn = api[name];
    if (!fn) throw new Error(`Unknown call ${name}`);
    return fn(...args);
  },
  on: (channel: string, cb: (payload: unknown) => void) => {
    const set = listeners.get(channel) ?? new Set();
    set.add(cb);
    listeners.set(channel, set);
    return () => set.delete(cb);
  },
  platform: "android",
};

// Notification and lock-screen buttons.
void YTBridge.addListener("media", (e) => {
  if (e.action === "play") void player.play();
  else if (e.action === "pause") void player.pause();
  else if (e.action === "toggle") void player.toggle();
  else if (e.action === "next") void player.next();
  else if (e.action === "prev") void player.prev();
  else if (e.action === "seek" && typeof e.position === "number") void player.seek(e.position);
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    saveStats(true);
    config.session = player.saved();
    saveConfig();
  }
});

export async function startBackend() {
  player.restore(config.session, config.volume, { shuffle: config.shuffle, repeat: config.repeat, autoplay: config.autoplay });
  player.state.vocalReducer = false;
  player.start();
  try {
    await yt.ready();
    void yt.setEq(config.eq.gains);
    await player.cueRestored();
  } catch (e) {
    broadcast("toast", { kind: "error", text: `Couldn't reach YouTube Music: ${e instanceof Error ? e.message : e}` });
  }
  if (config.autoUpdate) setTimeout(() => void checkUpdate(), 8000);
}
