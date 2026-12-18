import { app, BrowserWindow, ipcMain, shell, nativeTheme, globalShortcut, Tray, Menu, net, screen, clipboard, Notification, nativeImage } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { YTMusic, appUserAgentFix } from "./ytm.js";
import { Music } from "./music.js";
import { Player } from "./player.js";
import { Stats } from "./stats.js";
import { loadConfig, saveConfig, publicConfig, Config } from "./config.js";
import { DiscordPresence } from "./discord.js";
import { startMcp, McpHandle } from "./mcp.js";
import { Updater } from "./updater.js";
import { icons } from "./icons.js";
import type { PlayerState, Track } from "../core/types.js";
import { appUserModelId, fixShortcuts } from "./winid";

const here = path.dirname(fileURLToPath(import.meta.url));
const TOP_BAR = 44;

function releasesUrl(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(app.getAppPath(), "package.json"), "utf8"));
    const m = String(pkg.repository?.url ?? "").match(/github\.com[/:]([^/]+)\/([^/.]+)/);
    if (m) return `https://github.com/${m[1]}/${m[2]}/releases/latest`;
  } catch {
    /* ignore */
  }
  return "https://github.com";
}

app.setName("Ember Music");
const AUMID = appUserModelId("app.ember.music");
if (process.platform === "win32") app.setAppUserModelId(AUMID);
if (process.env.EMBER_MUSIC_DATA) app.setPath("userData", path.resolve(process.env.EMBER_MUSIC_DATA));
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
// Media keys are handled by Ember (global shortcuts), not by the hidden YT Music page.
app.commandLine.appendSwitch("disable-features", "HardwareMediaKeyHandling");
appUserAgentFix();

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let config: Config = loadConfig();
let win: BrowserWindow | null = null;
let mini: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let mcp: McpHandle | null = null;
let mcpError = "";

function broadcast(channel: string, payload: unknown) {
  for (const w of [win, mini]) if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
}

const yt = new YTMusic((a) => {
  broadcast("account", a);
  if (a.signedIn) void music.loadLikedIds();
});
const music = new Music(yt);
const stats = new Stats();
const discord = new DiscordPresence((s) => broadcast("discord", s));
const updater = new Updater((u) => broadcast("update", u), releasesUrl());

let lastTrackStart = 0;
const player = new Player(
  yt,
  music,
  (full, s) => {
    if (full) {
      broadcast("player", s);
      onStructural(s);
    } else broadcast("time", { position: s.position, duration: s.duration, playing: s.playing, buffering: s.buffering, ad: s.ad });
  },
  (t) => {
    lastTrackStart = Date.now();
    updateTray(t);
    if (t) void notifyTrack(t);
  },
);
player.onListen = (t, secs, session) => stats.add(t, secs, session);

/** A quiet desktop notification for the new song, only while Ember is in the background. */
async function notifyTrack(t: Track) {
  if (!config.notifications || !Notification.isSupported() || win?.isFocused()) return;
  const data = t.thumb ? await artData(t.thumb).catch(() => "") : "";
  new Notification({ title: t.title, body: t.artists.map((a) => a.name).join(", "), silent: true, ...(data ? { icon: nativeImage.createFromDataURL(data) } : {}) }).show();
}

function applyLoginItem() {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: config.openAtLogin, args: ["--hidden"] });
}

// ---------- presence, taskbar, tray ----------

let lastPresence = "";
function onStructural(s: PlayerState) {
  const t = s.queue[s.index];
  updateThumbar(s.playing);
  if (t) {
    win?.setTitle(`${t.title} · ${t.artists.map((a) => a.name).join(", ")}`);
  }
  updatePresence();
  saveSessionSoon();
}

function updatePresence() {
  const s = player.state;
  const t = player.current;
  if (!t) return discord.update(null);
  const key = `${t.id}|${s.playing}|${Math.round(s.position / 5)}`;
  if (key === lastPresence) return;
  lastPresence = key;
  const now = Date.now();
  discord.update({
    title: t.title,
    artist: t.artists.map((a) => a.name).join(", ") || t.subtitle,
    album: t.album?.name,
    art: t.thumb,
    url: `https://music.youtube.com/watch?v=${t.id}`,
    paused: !s.playing,
    start: now - s.position * 1000,
    end: s.duration ? now + (s.duration - s.position) * 1000 : undefined,
  });
}

function updateThumbar(playing: boolean) {
  if (process.platform !== "win32" || !win || win.isDestroyed()) return;
  try {
    win.setThumbarButtons([
      { tooltip: "Previous", icon: icons.prev(), click: () => void player.prev() },
      { tooltip: playing ? "Pause" : "Play", icon: playing ? icons.pause() : icons.play(), click: () => void player.toggle() },
      { tooltip: "Next", icon: icons.next(), click: () => void player.next() },
    ]);
  } catch {
    /* thumbnail toolbar unavailable */
  }
}

function createTray() {
  if (tray) return;
  tray = new Tray(icons.tray());
  tray.on("click", showMain);
  updateTray(player.current);
}

function updateTray(t: Track | null) {
  if (!tray) return;
  tray.setToolTip(t ? `Ember Music — ${t.title} · ${t.artists.map((a) => a.name).join(", ")}`.slice(0, 127) : "Ember Music");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...(t ? [{ label: `${t.title}`.slice(0, 60), enabled: false }, { type: "separator" as const }] : []),
      { label: "Play / Pause", click: () => void player.toggle() },
      { label: "Next", click: () => void player.next() },
      { label: "Previous", click: () => void player.prev() },
      { label: player.state.liked ? "Unlike" : "Like", enabled: !!t && music.signedIn, click: () => void player.toggleLike().catch(() => {}) },
      { type: "separator" },
      { label: "Show Ember Music", click: showMain },
      { label: "Mini player", click: () => toggleMini(true) },
      { type: "separator" },
      { label: "Quit", click: () => quit() },
    ]),
  );
}

function registerMediaKeys() {
  for (const k of ["MediaPlayPause", "MediaNextTrack", "MediaPreviousTrack", "MediaStop"]) globalShortcut.unregister(k);
  if (!config.mediaKeys) return;
  globalShortcut.register("MediaPlayPause", () => void player.toggle());
  globalShortcut.register("MediaNextTrack", () => void player.next());
  globalShortcut.register("MediaPreviousTrack", () => void player.prev());
  globalShortcut.register("MediaStop", () => void player.pause());
}

// ---------- windows ----------

function frame() {
  const light = config.appearance.theme === "light" || (config.appearance.theme === "system" && !nativeTheme.shouldUseDarkColors);
  return { bg: light ? "#f2f2f4" : "#0b0b0d", symbols: light ? "#1d1d1f" : "#f5f5f7" };
}

function loadRenderer(w: BrowserWindow, hash = "") {
  if (process.env.ELECTRON_RENDERER_URL) void w.loadURL(process.env.ELECTRON_RENDERER_URL + (hash ? "#" + hash : ""));
  else void w.loadFile(path.join(here, "../renderer/index.html"), hash ? { hash } : undefined);
}

function createMain() {
  const f = frame();
  win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 940,
    minHeight: 620,
    show: false,
    title: "Ember Music",
    titleBarStyle: "hidden",
    backgroundColor: f.bg,
    ...(process.platform === "darwin" ? { trafficLightPosition: { x: 16, y: 15 } } : { titleBarOverlay: { color: "#00000000", symbolColor: f.symbols, height: TOP_BAR } }),
    icon: path.join(here, "../../resources/icon.png"),
    webPreferences: { preload: path.join(here, "../preload/index.cjs"), sandbox: true, contextIsolation: true, backgroundThrottling: false },
  });
  win.once("ready-to-show", () => {
    if (!process.argv.includes("--hidden")) win?.show();
    updateThumbar(player.state.playing);
  });
  win.on("close", (e) => {
    if (quitting || !config.trayOnClose || process.platform === "darwin") return;
    e.preventDefault();
    win?.hide();
  });
  win.on("closed", () => {
    win = null;
    if (!config.trayOnClose) quit();
  });
  win.on("enter-full-screen", () => broadcast("fullscreen", true));
  win.on("leave-full-screen", () => broadcast("fullscreen", false));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  loadRenderer(win);
}

function showMain() {
  if (!win) createMain();
  win?.show();
  if (win?.isMinimized()) win.restore();
  win?.focus();
}

function toggleMini(open?: boolean) {
  const want = open ?? !(mini && !mini.isDestroyed() && mini.isVisible());
  if (!want) {
    mini?.close();
    showMain();
    return;
  }
  if (!mini || mini.isDestroyed()) {
    const area = screen.getPrimaryDisplay().workArea;
    mini = new BrowserWindow({
      width: 400,
      height: 132,
      x: area.x + area.width - 420,
      y: area.y + area.height - 152,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: false,
      maximizable: false,
      fullscreenable: false,
      title: "Ember Music mini player",
      show: false,
      backgroundColor: "#00000000",
      icon: path.join(here, "../../resources/icon.png"),
      webPreferences: { preload: path.join(here, "../preload/index.cjs"), sandbox: true, contextIsolation: true },
    });
    mini.setAlwaysOnTop(true, "floating");
    mini.once("ready-to-show", () => mini?.show());
    mini.on("closed", () => (mini = null));
    loadRenderer(mini, "mini");
  } else mini.show();
  win?.hide();
}

function quit() {
  quitting = true;
  app.quit();
}

// ---------- session persistence ----------

let saveTimer: NodeJS.Timeout | null = null;
function saveSessionSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    config.session = player.saved();
    config.volume = player.state.volume;
    config.shuffle = player.state.shuffle;
    config.repeat = player.state.repeat;
    config.autoplay = player.state.autoplay;
    saveConfig(config);
  }, 4000);
}

// ---------- MCP ----------

async function restartMcp() {
  await mcp?.close().catch(() => {});
  mcp = null;
  mcpError = "";
  if (!config.mcp.enabled) return;
  try {
    mcp = await startMcp(music, player, config.mcp.port, config.mcp.token);
  } catch (e) {
    mcpError = e instanceof Error ? e.message : String(e);
  }
}

function mcpInfo() {
  const url = mcp ? `http://127.0.0.1:${mcp.port}/mcp/${config.mcp.token}` : "";
  return { enabled: config.mcp.enabled, running: !!mcp, url, error: mcpError, claudeCommand: url ? `claude mcp add --transport http ember-music ${url}` : "" };
}

// ---------- IPC ----------

const artCache = new Map<string, string>();
async function artData(url: string): Promise<string> {
  if (!/^https:\/\/([\w-]+\.)*(googleusercontent|ggpht|ytimg)\.com\//.test(url)) return "";
  const hit = artCache.get(url);
  if (hit) return hit;
  const r = await net.fetch(url);
  if (!r.ok) return "";
  const buf = Buffer.from(await r.arrayBuffer());
  const data = `data:${r.headers.get("content-type") || "image/jpeg"};base64,${buf.toString("base64")}`;
  artCache.set(url, data);
  if (artCache.size > 40) artCache.delete(artCache.keys().next().value!);
  return data;
}

type Fn = (...args: any[]) => unknown; // eslint-disable-line @typescript-eslint/no-explicit-any
const api: Record<string, Fn> = {
  // data
  home: () => music.home(),
  browse: (id: string, params?: string) => music.browse(id, params),
  playlist: (id: string) => (id === "VLLM" ? music.likedSongs() : music.fullPlaylist(id, 1500)),
  more: (token: string) => music.more(token),
  search: (q: string, filter?: string) => music.search(q, filter),
  suggest: (q: string) => music.suggest(q),
  lyrics: (t: Track) => music.lyrics(t),
  account: () => yt.account,
  signIn: () => yt.signIn(win ?? undefined),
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
  art: (url: string) => artData(url).catch(() => ""),

  // player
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
  stats: (days?: number) => stats.summary(days ?? 30),
  clearStats: () => stats.clear(),
  vocal: (on: boolean) => {
    config.karaoke.vocalReducer = on;
    saveConfig(config);
    return player.setVocalReducer(on);
  },
  levels: () => yt.levels(),

  // app
  config: () => publicConfig(config),
  setConfig: (patch: Partial<Config>) => {
    const before = config;
    config = { ...config, ...patch, appearance: { ...config.appearance, ...patch.appearance }, discord: { ...config.discord, ...patch.discord }, mcp: { ...config.mcp, ...patch.mcp }, karaoke: { ...config.karaoke, ...patch.karaoke } };
    saveConfig(config);
    if (patch.discord) discord.configure(config.discord.enabled, config.discord.clientId);
    if (patch.mediaKeys !== undefined) registerMediaKeys();
    if (patch.eq) void yt.setEq(config.eq.gains);
    if (patch.openAtLogin !== undefined) applyLoginItem();
    if (patch.mcp && (before.mcp.enabled !== config.mcp.enabled || before.mcp.port !== config.mcp.port)) void restartMcp().then(() => broadcast("mcp", mcpInfo()));
    if (patch.appearance && win && process.platform !== "darwin") {
      const f = frame();
      win.setTitleBarOverlay({ color: "#00000000", symbolColor: f.symbols, height: TOP_BAR });
      win.setBackgroundColor(f.bg);
    }
    broadcast("config", publicConfig(config));
    return publicConfig(config);
  },
  mcpInfo: () => mcpInfo(),
  discordStatus: () => discord.status,
  updateStatus: () => updater.status,
  checkUpdate: () => updater.check(),
  installUpdate: () => updater.install(),
  version: () => app.getVersion(),
  platform: () => process.platform,
  external: (url: string) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
  },
  copy: (s: string) => clipboard.writeText(String(s)),
  mini: (open?: boolean) => toggleMini(open),
  showMain: () => showMain(),
  fullscreen: (on?: boolean) => {
    if (!win) return false;
    win.setFullScreen(on ?? !win.isFullScreen());
    return win.isFullScreen();
  },
  closeWindow: () => BrowserWindow.getFocusedWindow()?.close(),
  debugPlayer: () => yt.showPlayer(),
};

ipcMain.handle("call", async (_e, name: string, ...args: unknown[]) => {
  const fn = api[name];
  if (!fn) throw new Error(`Unknown call ${name}`);
  return fn(...args);
});

// ---------- lifecycle ----------

app.on("second-instance", () => showMain());
app.on("activate", () => showMain());
app.on("before-quit", () => {
  quitting = true;
  config.session = player.saved();
  config.volume = player.state.volume;
  saveConfig(config, true);
  stats.flush();
});
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  if (quitting || !config.trayOnClose) app.quit();
});

app.whenReady().then(async () => {
    fixShortcuts(AUMID);
  nativeTheme.themeSource = config.appearance.theme === "system" ? "system" : config.appearance.theme;
  yt.init();
  createMain();
  createTray();
  registerMediaKeys();
  applyLoginItem();
  player.restore(config.session, config.volume, { shuffle: config.shuffle, repeat: config.repeat, autoplay: config.autoplay });
  player.state.vocalReducer = false;
  player.start();
  discord.configure(config.discord.enabled, config.discord.clientId);
  void restartMcp().then(() => broadcast("mcp", mcpInfo()));
  if (config.autoUpdate) updater.schedule(() => config.autoUpdate);
  try {
    await yt.ready();
    void yt.setEq(config.eq.gains);
    await player.cueRestored();
  } catch (e) {
    broadcast("toast", { kind: "error", text: `Couldn't reach YouTube Music: ${e instanceof Error ? e.message : e}` });
  }
  // Keep Discord's progress honest after seeks.
  setInterval(updatePresence, 15000);
  void lastTrackStart;
});
