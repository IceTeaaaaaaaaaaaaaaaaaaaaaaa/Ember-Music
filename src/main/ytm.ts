// The bridge to YouTube Music. A hidden music.youtube.com window does two jobs:
//  1. API calls: innertube requests are made from inside the page, so they carry the user's
//     signed-in cookies and the same headers YT Music itself sends.
//  2. Playback: its built-in player plays whatever Ember asks for; Ember draws its own UI on top.
// Sign-in happens once in a visible window on the same persistent session.
import { app, BrowserWindow, session, Session } from "electron";
import type { Account } from "../core/types.js";
import { parseAccount } from "../core/parse.js";

export const ORIGIN = "https://music.youtube.com";
const PARTITION = "persist:ytmusic";
// A plain desktop Chrome user agent: Google refuses sign-in from agents that say "Electron".
// Google refuses sign-in from embedded Chromium ("This browser or app may not be secure"); it accepts Firefox.
// The sign-in window therefore looks like Firefox: its user agent, no Chrome client-hint headers and no
// navigator.userAgentData. Everything else keeps the Chrome user agent.
const FIREFOX_UA =
  process.platform === "darwin"
    ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0"
    : "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
const HIDE_CHROMIUM = "try { delete Object.getPrototypeOf(navigator).userAgentData; } catch {}";

const CHROME_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome?.split(".")[0] ?? "140"}.0.0.0 Safari/537.36`;

/** Runs in the YT Music page (main world). Installs window.__ember with API, player and audio helpers. */
const HELPER = String.raw`(() => {
  if (window.__ember && window.__ember.ver === 3) return true;
  const E = (window.__ember = { ver: 3 });
  try {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  } catch (e) {}
  E.auth = async () => {
    const m = document.cookie.match(/(?:^|;\s*)(?:__Secure-3PAPISID|SAPISID)=([^;]+)/);
    if (!m) return {};
    const ts = Math.floor(Date.now() / 1000);
    const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(ts + " " + m[1] + " " + location.origin));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return { authorization: "SAPISIDHASH " + ts + "_" + hex, "x-goog-authuser": "0", "x-origin": location.origin };
  };
  E.api = async (ep, body, qs) => {
    const ctx = JSON.parse(JSON.stringify(ytcfg.get("INNERTUBE_CONTEXT")));
    ctx.client.hl = "en";
    const headers = Object.assign(
      {
        "content-type": "application/json",
        "x-youtube-client-name": String(ytcfg.get("INNERTUBE_CONTEXT_CLIENT_NAME") || 67),
        "x-youtube-client-version": ytcfg.get("INNERTUBE_CLIENT_VERSION"),
        "x-goog-visitor-id": ytcfg.get("VISITOR_DATA") || "",
      },
      await E.auth(),
    );
    const r = await fetch("/youtubei/v1/" + ep + "?prettyPrint=false" + (qs || ""), { method: "POST", headers, credentials: "include", body: JSON.stringify(Object.assign({ context: ctx }, body)) });
    const t = await r.text();
    if (!r.ok) throw new Error("YouTube Music answered " + r.status + ": " + t.slice(0, 160));
    return t;
  };
  E.p = () => document.getElementById("movie_player");
  E.v = () => document.querySelector("video");
  // Web Audio graph: analyser for the visuals, and a center-channel canceller for karaoke.
  E.audio = () => {
    const v = E.v();
    if (!v) return null;
    if (E.a && E.a.v === v) return E.a;
    try {
      const ctx = (E.ctx = E.ctx || new AudioContext());
      const src = ctx.createMediaElementSource(v);
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      wet.gain.value = 0;
      const split = ctx.createChannelSplitter(2);
      const inv = ctx.createGain();
      inv.gain.value = -1;
      const side = ctx.createGain();
      side.channelCount = 1;
      side.channelCountMode = "explicit";
      const low = ctx.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.value = 140;
      const sideHp = ctx.createBiquadFilter();
      sideHp.type = "highpass";
      sideHp.frequency.value = 140;
      src.connect(dry);
      src.connect(split);
      split.connect(side, 0);
      split.connect(inv, 1);
      inv.connect(side);
      side.connect(sideHp);
      sideHp.connect(wet);
      src.connect(low);
      low.connect(wet);
      const out = ctx.createGain();
      dry.connect(out);
      wet.connect(out);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.78;
      out.connect(an);
      an.connect(ctx.destination);
      E.a = { v, ctx, dry, wet, an, buf: new Uint8Array(an.frequencyBinCount) };
      if (E.karaoke) E.setKaraoke(true);
      return E.a;
    } catch (e) {
      return null;
    }
  };
  E.setKaraoke = (on) => {
    E.karaoke = !!on;
    const a = E.audio();
    if (!a) return false;
    const t = a.ctx.currentTime;
    a.dry.gain.setTargetAtTime(on ? 0 : 1, t, 0.08);
    a.wet.gain.setTargetAtTime(on ? 1.35 : 0, t, 0.08);
    return true;
  };
  E.levels = () => {
    const a = E.audio();
    if (!a) return null;
    if (a.ctx.state === "suspended") a.ctx.resume();
    a.an.getByteFrequencyData(a.buf);
    const out = [];
    const n = a.buf.length;
    // 24 log-spaced bands
    for (let i = 0; i < 24; i++) {
      const lo = Math.floor(Math.pow(n, i / 24)), hi = Math.max(lo + 1, Math.floor(Math.pow(n, (i + 1) / 24)));
      let s = 0;
      for (let j = lo; j < hi && j < n; j++) s += a.buf[j];
      out.push(Math.round(s / (hi - lo)));
    }
    return out;
  };
  E.state = () => {
    const p = E.p();
    if (!p || !p.getPlayerState) return null;
    const v = E.v();
    const d = (p.getVideoData && p.getVideoData()) || {};
    // "Are you still listening?" and similar prompts pause playback; confirm them.
    const ask = document.querySelector("ytmusic-you-there-renderer button, tp-yt-paper-dialog ytmusic-you-there-renderer #button");
    if (ask) ask.click();
    const skip = document.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button");
    if (skip) skip.click();
    let ps = "";
    try { ps = (p.getPlayerResponse && p.getPlayerResponse() && p.getPlayerResponse().playabilityStatus.status) || ""; } catch (e) {}
    return {
      s: p.getPlayerState(),
      t: v ? v.currentTime : p.getCurrentTime(),
      d: p.getDuration(),
      id: d.video_id || "",
      ad: p.classList.contains("ad-showing") || p.classList.contains("ad-interrupting"),
      paused: v ? v.paused : true,
      ps,
    };
  };
  E.load = (id, start, play) => {
    const p = E.p();
    if (!p) return false;
    if (play) p.loadVideoById({ videoId: id, startSeconds: start || 0 });
    else p.cueVideoById({ videoId: id, startSeconds: start || 0 });
    E.audio();
    return true;
  };
  return true;
})()`;

export interface RawState {
  s: number;
  t: number;
  d: number;
  id: string;
  ad: boolean;
  paused: boolean;
  ps: string;
}

export class YTMusic {
  ses!: Session;
  win: BrowserWindow | null = null;
  private readyPromise: Promise<void> | null = null;
  account: Account = { signedIn: false };
  private signInWin: BrowserWindow | null = null;

  constructor(private readonly onAccount: (a: Account) => void) {}

  init() {
    this.ses = session.fromPartition(PARTITION);
    this.ses.setUserAgent(CHROME_UA);
    this.ses.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === "media" || perm === "fullscreen" || perm === "clipboard-sanitized-write"));
  }

  /** Make sure the hidden player page is loaded and helpers are installed. */
  ready(): Promise<void> {
    if (this.readyPromise && this.win && !this.win.isDestroyed()) return this.readyPromise;
    this.readyPromise = this.boot().catch((e) => {
      this.readyPromise = null;
      throw e;
    });
    return this.readyPromise;
  }

  private async boot() {
    // Reject non-essential cookies on the EU consent wall (the most privacy-preserving choice).
    const socs = await this.ses.cookies.get({ name: "SOCS" });
    if (!socs.length) {
      await this.ses.cookies.set({ url: "https://www.youtube.com", domain: ".youtube.com", name: "SOCS", value: "CAI", secure: true, sameSite: "lax", expirationDate: Date.now() / 1000 + 3.15e7 });
    }
    if (!this.win || this.win.isDestroyed()) {
      this.win = new BrowserWindow({
        show: false,
        width: 1100,
        height: 760,
        title: "Ember Music player",
        skipTaskbar: true,
        webPreferences: { session: this.ses, backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required", sandbox: true, contextIsolation: true },
      });
      this.win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      // Tests run silently.
      if (process.env.EMBER_MUSIC_MUTE) this.win.webContents.setAudioMuted(true);
      this.win.webContents.on("did-finish-load", () => void this.exec(HELPER).catch(() => {}));
      this.win.webContents.on("render-process-gone", () => {
        this.readyPromise = null;
      });
      await this.win.loadURL(ORIGIN + "/");
    }
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const ok = await this.exec<boolean>("!!(window.ytcfg && ytcfg.get('INNERTUBE_API_KEY') && document.getElementById('movie_player'))").catch(() => false);
      if (ok) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    await this.exec(HELPER);
    void this.refreshAccount();
  }

  exec<T = unknown>(code: string): Promise<T> {
    if (!this.win || this.win.isDestroyed()) return Promise.reject(new Error("YouTube Music isn't loaded"));
    return this.win.webContents.executeJavaScript(code, true) as Promise<T>;
  }

  /** POST to an innertube endpoint (browse, search, next, like/like, …) and parse the JSON. */
  async call<T = any>(endpoint: string, body: Record<string, unknown>, qs = ""): Promise<T> {
    await this.ready();
    const raw = await this.exec<string>(`(window.__ember || (${HELPER}, window.__ember)).api(${JSON.stringify(endpoint)}, ${JSON.stringify(body)}, ${JSON.stringify(qs)})`);
    return JSON.parse(raw) as T;
  }

  async refreshAccount(): Promise<Account> {
    try {
      const loggedIn = await this.exec<boolean>("!!ytcfg.get('LOGGED_IN')");
      this.account = loggedIn ? parseAccount(await this.call("account/account_menu", {})) : { signedIn: false };
      if (loggedIn && !this.account.signedIn) this.account = { signedIn: true, name: "YouTube Music" };
    } catch {
      this.account = { signedIn: false };
    }
    this.onAccount(this.account);
    return this.account;
  }

  /** Opens Google sign-in; resolves once the user lands back on YT Music signed in (or closes the window). */
  signIn(parent?: BrowserWindow): Promise<Account> {
    if (this.signInWin && !this.signInWin.isDestroyed()) {
      this.signInWin.focus();
      return Promise.resolve(this.account);
    }
    return new Promise((resolve) => {
      const w = (this.signInWin = new BrowserWindow({
        width: 480,
        height: 720,
        parent,
        modal: false,
        title: "Sign in to YouTube Music",
        autoHideMenuBar: true,
        backgroundColor: "#111113",
        webPreferences: { session: this.ses, sandbox: true, contextIsolation: true },
      }));
      // Look like Firefox (see FIREFOX_UA).
      w.webContents.setUserAgent(FIREFOX_UA);
      const wcId = w.webContents.id;
      this.ses.webRequest.onBeforeSendHeaders((details, cb) => {
        if (details.webContentsId !== wcId) return cb({ requestHeaders: details.requestHeaders });
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(details.requestHeaders)) if (!/^sec-ch-ua/i.test(k)) headers[k] = v;
        headers["User-Agent"] = FIREFOX_UA;
        cb({ requestHeaders: headers });
      });
      try {
        w.webContents.debugger.attach("1.3");
        void w.webContents.debugger.sendCommand("Page.enable");
        void w.webContents.debugger.sendCommand("Page.addScriptToEvaluateOnNewDocument", { source: HIDE_CHROMIUM, runImmediately: true });
      } catch {
        /* the user agent and headers alone usually suffice */
      }
      const target =
        "https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=" +
        encodeURIComponent("https://www.youtube.com/signin?action_handle_signin=true&app=desktop&next=" + encodeURIComponent(ORIGIN + "/"));
      let done = false;
      const finish = async () => {
        if (done) return;
        done = true;
        if (!w.isDestroyed()) w.close();
        this.signInWin = null;
        this.ses.webRequest.onBeforeSendHeaders(null);
        await this.reload();
        resolve(await this.refreshAccount());
      };
      w.webContents.on("did-navigate", (_e, url) => {
        if (url.startsWith(ORIGIN)) void finish();
      });
      w.on("closed", () => void finish());
      void w.loadURL(target);
    });
  }

  async signOut() {
    await this.ses.clearStorageData({ storages: ["cookies", "localstorage", "indexdb", "serviceworkers", "cachestorage"] });
    await this.reload();
    return this.refreshAccount();
  }

  async reload() {
    this.readyPromise = null;
    if (this.win && !this.win.isDestroyed()) {
      await this.win.loadURL(ORIGIN + "/");
    }
    await this.ready();
  }

  // ---------- playback ----------

  async load(videoId: string, start = 0, play = true) {
    await this.ready();
    await this.exec(`window.__ember.load(${JSON.stringify(videoId)}, ${Number(start) || 0}, ${play})`);
  }
  play() {
    return this.exec(`(() => { const p = window.__ember.p(); p && p.playVideo(); const a = window.__ember.audio(); if (a && a.ctx.state === 'suspended') a.ctx.resume(); })()`).catch(() => {});
  }
  pause() {
    return this.exec(`(() => { const p = window.__ember.p(); p && p.pauseVideo(); })()`).catch(() => {});
  }
  seek(t: number) {
    return this.exec(`(() => { const p = window.__ember.p(); p && p.seekTo(${Number(t) || 0}, true); })()`).catch(() => {});
  }
  setVolume(v: number, muted: boolean) {
    const vol = Math.round(Math.max(0, Math.min(1, v)) * 100);
    return this.exec(`(() => { const p = window.__ember && window.__ember.p(); if (!p) return; p.setVolume(${vol}); ${muted ? "p.mute()" : "p.unMute()"}; })()`).catch(() => {});
  }
  setKaraoke(on: boolean) {
    return this.exec<boolean>(`window.__ember ? window.__ember.setKaraoke(${on}) : false`).catch(() => false);
  }
  state(): Promise<RawState | null> {
    return this.exec<RawState | null>("window.__ember ? window.__ember.state() : null").catch(() => null);
  }
  levels(): Promise<number[] | null> {
    return this.exec<number[] | null>("window.__ember ? window.__ember.levels() : null").catch(() => null);
  }

  /** Debug: show the hidden YT Music window. */
  showPlayer() {
    this.win?.show();
  }
}

export function appUserAgentFix() {
  app.userAgentFallback = CHROME_UA;
}
