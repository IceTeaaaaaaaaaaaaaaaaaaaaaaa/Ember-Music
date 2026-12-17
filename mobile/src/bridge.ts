// The Android side of YTEngine: a hidden music.youtube.com WebView owned by the native YTBridge plugin.
// The same page helper as on desktop (src/core/helper.ts) runs in it, so API calls and playback behave alike.
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { RawState, YTEngine } from "../../src/core/engine";
import type { Account } from "../../src/core/types";
import { HELPER } from "../../src/core/helper";
import { parseAccount } from "../../src/core/parse";

interface YTBridgePlugin {
  start(): Promise<void>;
  /** Evaluate an expression (may be a promise) in the YT Music page; resolves with its JSON. */
  exec(o: { code: string }): Promise<{ json: string }>;
  signIn(): Promise<{ done: boolean }>;
  signOut(): Promise<void>;
  reload(): Promise<void>;
  setMedia(o: { title: string; artist: string; art: string; playing: boolean; position: number; duration: number }): Promise<void>;
  clearMedia(): Promise<void>;
  addListener(ev: "pageLoaded", cb: (e: { url: string }) => void): Promise<PluginListenerHandle>;
  addListener(ev: "media", cb: (e: { action: string; position?: number }) => void): Promise<PluginListenerHandle>;
}

export const YTBridge = registerPlugin<YTBridgePlugin>("YTBridge");

export class AndroidYT implements YTEngine {
  account: Account = { signedIn: false };
  private readyPromise: Promise<void> | null = null;

  constructor(private readonly onAccount: (a: Account) => void) {
    void YTBridge.addListener("pageLoaded", () => void this.exec(HELPER).catch(() => {}));
  }

  async exec<T = unknown>(code: string): Promise<T> {
    const { json } = await YTBridge.exec({ code });
    return (json === undefined || json === "undefined" ? null : JSON.parse(json)) as T;
  }

  ready(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this.boot().catch((e) => {
      this.readyPromise = null;
      throw e;
    });
    return this.readyPromise;
  }

  private async boot() {
    await YTBridge.start();
    const deadline = Date.now() + 40000;
    while (Date.now() < deadline) {
      const ok = await this.exec<boolean>("!!(window.ytcfg && ytcfg.get('INNERTUBE_API_KEY') && document.getElementById('movie_player'))").catch(() => false);
      if (ok) break;
      await new Promise((r) => setTimeout(r, 400));
    }
    await this.exec(HELPER);
    void this.refreshAccount();
  }

  async call<T = any>(endpoint: string, body: Record<string, unknown>, qs = ""): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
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

  async signIn(): Promise<Account> {
    await YTBridge.signIn();
    this.readyPromise = null;
    await this.ready();
    return this.refreshAccount();
  }

  async signOut(): Promise<Account> {
    await YTBridge.signOut();
    this.readyPromise = null;
    await this.ready();
    return this.refreshAccount();
  }

  async load(videoId: string, start = 0, play = true) {
    await this.ready();
    await this.exec(`window.__ember.load(${JSON.stringify(videoId)}, ${Number(start) || 0}, ${play})`);
  }
  play() {
    return this.exec(`(() => { const p = window.__ember.p(); p && p.playVideo(); const a = window.__ember.audio(); if (a && a.ctx.state === 'suspended') a.ctx.resume(); return true; })()`).catch(() => {});
  }
  pause() {
    return this.exec(`(() => { const p = window.__ember.p(); p && p.pauseVideo(); return true; })()`).catch(() => {});
  }
  seek(t: number) {
    return this.exec(`(() => { const p = window.__ember.p(); p && p.seekTo(${Number(t) || 0}, true); return true; })()`).catch(() => {});
  }
  setVolume(v: number, muted: boolean) {
    const vol = Math.round(Math.max(0, Math.min(1, v)) * 100);
    return this.exec(`(() => { const p = window.__ember && window.__ember.p(); if (!p) return false; p.setVolume(${vol}); ${muted ? "p.mute()" : "p.unMute()"}; return true; })()`).catch(() => {});
  }
  setEq(gains: number[]) {
    return this.exec<boolean>(`(window.__ember && window.__ember.setEq) ? window.__ember.setEq(${JSON.stringify(gains.map((g) => Number(g) || 0))}) : false`).catch(() => false);
  }
  fade(to: number, secs: number) {
    return this.exec<boolean>(`(window.__ember && window.__ember.fade) ? window.__ember.fade(${Number(to)}, ${Number(secs)}) : false`).catch(() => false);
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
}
