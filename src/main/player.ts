// The queue and transport. Lives in the main process so the window, mini player, tray, media keys
// and MCP server all drive one player. The hidden YT Music page does the actual audio.
import type { PlayerState, RepeatMode, Track } from "../core/types.js";
import { Music } from "./music.js";
import type { YTEngine } from "../core/engine.js";

const TICK_MS = 250;

export interface SavedSession {
  queue: Track[];
  index: number;
  position: number;
  source: string;
}

export class Player {
  state: PlayerState = {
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
  /** Called with each second of real listening, for the stats page. */
  onListen: ((t: Track, secs: number, session: number) => void) | null = null;
  private lastTick = 0;
  private fading = false;
  /** Queue order before shuffling, so turning shuffle off restores it. */
  private unshuffled: Track[] | null = null;
  private radioToken: string | undefined;
  private radioSeed = "";
  private fetchingRadio = false;
  private timer: NodeJS.Timeout | null = null;
  private loadedId = "";
  private loadedAt = 0;
  private stallSince = 0;
  private wantPlaying = false;
  private lastStructural = "";

  constructor(
    private readonly yt: YTEngine,
    private readonly music: Music,
    private readonly emit: (full: boolean, s: PlayerState) => void,
    private readonly onTrackChange: (t: Track | null) => void,
  ) {}

  get current(): Track | null {
    return this.state.queue[this.state.index] ?? null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  restore(s: SavedSession | undefined, volume: number, opts: { shuffle?: boolean; repeat?: RepeatMode; autoplay?: boolean }) {
    this.state.volume = volume;
    if (opts.repeat) this.state.repeat = opts.repeat;
    if (opts.autoplay !== undefined) this.state.autoplay = opts.autoplay;
    if (s?.queue?.length && s.index >= 0 && s.index < s.queue.length) {
      this.state.queue = s.queue;
      this.state.index = s.index;
      this.state.position = s.position || 0;
      this.state.duration = s.queue[s.index].duration ?? 0;
      this.state.source = s.source || "";
      this.state.shuffle = !!opts.shuffle;
    }
    this.push(true);
  }

  /** Cue the restored track (paused) once YT Music is up. */
  async cueRestored() {
    const t = this.current;
    if (!t) return;
    try {
      await this.yt.setVolume(this.state.volume, this.state.muted);
      await this.yt.load(t.id, this.state.position, false);
      this.loadedId = t.id;
      this.loadedAt = Date.now();
      void this.refreshLiked();
    } catch {
      /* will load on play */
    }
  }

  saved(): SavedSession {
    return { queue: this.state.queue.slice(0, 500), index: this.state.index, position: this.state.position, source: this.state.source };
  }

  private push(full = false) {
    if (!full) {
      const sig = `${this.state.index}|${this.state.queue.length}|${this.current?.id}|${this.state.playing}|${this.state.buffering}|${this.state.ad}|${this.state.shuffle}|${this.state.repeat}|${this.state.autoplay}|${this.state.volume}|${this.state.muted}|${this.state.liked}|${this.state.vocalReducer}|${this.state.error}|${this.state.ready}|${Math.round(this.state.duration)}|${this.state.sleepAt}|${this.state.sleepEnd}`;
      full = sig !== this.lastStructural;
      this.lastStructural = sig;
    } else this.lastStructural = "";
    this.emit(full, this.state);
  }

  // ---------- starting playback ----------

  async playList(tracks: Track[], index = 0, source = "", opts: { shuffle?: boolean } = {}) {
    if (!tracks.length) return;
    this.radioToken = undefined;
    this.radioSeed = "";
    this.unshuffled = null;
    this.state.queue = tracks.slice();
    this.state.index = Math.max(0, Math.min(index, tracks.length - 1));
    this.state.source = source;
    this.state.shuffle = false;
    if (opts.shuffle) {
      this.state.index = Math.floor(Math.random() * tracks.length);
      this.setShuffle(true, false);
    }
    await this.loadCurrent(true);
  }

  /** Play one song and keep going with YouTube Music's radio for it. */
  async playRadio(track: Track, source?: string) {
    this.unshuffled = null;
    this.state.shuffle = false;
    this.state.queue = [track];
    this.state.index = 0;
    this.state.source = source ?? `${track.title} radio`;
    this.radioToken = undefined;
    this.radioSeed = track.id;
    const loading = this.loadCurrent(true);
    try {
      const info = await this.music.next({ videoId: track.id, radio: true });
      if (this.current?.id !== track.id) return;
      const known = new Set(this.state.queue.map((t) => t.id));
      this.state.queue.push(...info.tracks.filter((t) => !known.has(t.id)));
      this.radioToken = info.continuation;
      this.push(true);
    } catch {
      /* radio is a bonus */
    }
    await loading;
  }

  /** Play any watch playlist (album OLAK…, mix RD…, playlist PL…) through the `next` endpoint. */
  async playPlaylistId(playlistId: string, source = "", opts: { shuffle?: boolean; videoId?: string } = {}) {
    const info = await this.music.next({ playlistId: playlistId.replace(/^VL/, ""), videoId: opts.videoId });
    if (!info.tracks.length) throw new Error("That playlist has nothing playable.");
    await this.playList(info.tracks, 0, source, { shuffle: opts.shuffle });
    // Mixes (RD…) go on forever; keep their continuation as the radio.
    if (/^RD/.test(playlistId)) this.radioToken = info.continuation;
  }

  private async loadCurrent(play: boolean) {
    const t = this.current;
    this.state.error = "";
    if (!t) {
      this.state.playing = false;
      this.push(true);
      return;
    }
    this.wantPlaying = play;
    this.state.position = 0;
    this.state.duration = t.duration ?? 0;
    this.state.playing = play;
    this.state.buffering = play;
    this.state.liked = this.music.likedIds.has(t.id);
    this.loadedId = t.id;
    this.loadedAt = Date.now();
    this.stallSince = 0;
    this.push(true);
    this.onTrackChange(t);
    try {
      await this.yt.setVolume(this.state.volume, this.state.muted);
      await this.yt.load(t.id, 0, play);
      if (this.state.vocalReducer) await this.yt.setKaraoke(true);
    } catch (e) {
      this.state.error = e instanceof Error ? e.message : String(e);
      this.push(true);
    }
    void this.refreshLiked();
    void this.topUpRadio();
  }

  private async refreshLiked() {
    const t = this.current;
    if (!t || !this.music.signedIn) return;
    const liked = await this.music.isLiked(t.id);
    if (this.current?.id === t.id && liked !== this.state.liked) {
      this.state.liked = liked;
      this.push(true);
    }
  }

  // ---------- transport ----------

  async toggle() {
    if (this.state.playing) await this.pause();
    else await this.play();
  }

  async play() {
    if (!this.current) return;
    this.wantPlaying = true;
    this.state.playing = true;
    if (this.loadedId !== this.current.id) {
      const pos = this.state.position;
      this.loadedId = this.current.id;
      this.loadedAt = Date.now();
      await this.yt.setVolume(this.state.volume, this.state.muted);
      await this.yt.load(this.current.id, pos, true);
    } else await this.yt.play();
    this.push(true);
  }

  async pause() {
    this.wantPlaying = false;
    this.state.playing = false;
    await this.yt.pause();
    this.push(true);
  }

  /** Sleep timer: minutes from now, "end" for the end of this song, or 0 to cancel. */
  setSleep(v: number | "end") {
    this.state.sleepEnd = v === "end";
    this.state.sleepAt = typeof v === "number" && v > 0 ? Date.now() + v * 60000 : 0;
    if (this.fading) {
      this.fading = false;
      void this.yt.fade(1, 0.3);
    }
    this.push(true);
  }

  private async sleepNow() {
    this.state.sleepAt = 0;
    this.state.sleepEnd = false;
    this.fading = false;
    await this.pause();
    await this.yt.fade(1, 0.2);
  }

  async next(auto = false) {
    const q = this.state.queue;
    if (!q.length) return;
    if (auto && this.state.sleepEnd) {
      // Sleep at the end of the song: stop here, with the next song ready.
      if (this.state.index < q.length - 1) {
        this.state.index++;
        await this.loadCurrent(false);
      }
      await this.sleepNow();
      return;
    }
    if (auto && this.state.repeat === "one") {
      await this.seek(0);
      await this.yt.play();
      return;
    }
    if (this.state.index < q.length - 1) {
      this.state.index++;
    } else {
      if (this.state.autoplay && (await this.topUpRadio(true))) {
        this.state.index++;
      } else if (this.state.repeat === "all" || !auto) {
        this.state.index = 0;
        if (auto && this.state.repeat !== "all") return this.stopAtEnd();
      } else return this.stopAtEnd();
    }
    await this.loadCurrent(true);
  }

  private async stopAtEnd() {
    this.state.playing = false;
    this.wantPlaying = false;
    this.state.position = 0;
    await this.yt.pause();
    await this.yt.seek(0);
    this.push(true);
  }

  async prev() {
    if (this.state.position > 3 || this.state.index === 0) {
      await this.seek(0);
      return;
    }
    this.state.index--;
    await this.loadCurrent(true);
  }

  async jump(index: number) {
    if (index < 0 || index >= this.state.queue.length) return;
    this.state.index = index;
    await this.loadCurrent(true);
  }

  async seek(t: number) {
    this.state.position = Math.max(0, t);
    await this.yt.seek(this.state.position);
    this.push(false);
  }

  async setVolume(v: number) {
    this.state.volume = Math.max(0, Math.min(1, v));
    if (this.state.volume > 0) this.state.muted = false;
    await this.yt.setVolume(this.state.volume, this.state.muted);
    this.push(true);
  }

  async setMuted(m: boolean) {
    this.state.muted = m;
    await this.yt.setVolume(this.state.volume, m);
    this.push(true);
  }

  setShuffle(on: boolean, emit = true) {
    const q = this.state.queue;
    const cur = this.current;
    if (on && !this.state.shuffle) {
      this.unshuffled = q.slice();
      const rest = q.filter((_, i) => i !== this.state.index);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      this.state.queue = cur ? [cur, ...rest] : rest;
      this.state.index = cur ? 0 : -1;
    } else if (!on && this.state.shuffle) {
      if (this.unshuffled) {
        const extra = q.filter((t) => !this.unshuffled!.includes(t));
        this.state.queue = [...this.unshuffled.filter((t) => q.includes(t)), ...extra];
        this.state.index = cur ? this.state.queue.indexOf(cur) : -1;
      }
      this.unshuffled = null;
    }
    this.state.shuffle = on;
    if (emit) this.push(true);
  }

  setRepeat(r: RepeatMode) {
    this.state.repeat = r;
    this.push(true);
  }

  cycleRepeat() {
    this.setRepeat(this.state.repeat === "off" ? "all" : this.state.repeat === "all" ? "one" : "off");
  }

  setAutoplay(on: boolean) {
    this.state.autoplay = on;
    this.push(true);
    if (on) void this.topUpRadio();
  }

  async setVocalReducer(on: boolean) {
    this.state.vocalReducer = on;
    await this.yt.setKaraoke(on);
    this.push(true);
  }

  // ---------- queue edits ----------

  addNext(tracks: Track[]) {
    if (!tracks.length) return;
    if (!this.current) return void this.playList(tracks, 0, "Queue");
    this.state.queue.splice(this.state.index + 1, 0, ...tracks);
    this.push(true);
  }

  addToQueue(tracks: Track[]) {
    if (!tracks.length) return;
    if (!this.current) return void this.playList(tracks, 0, "Queue");
    // Before the radio tail, so added songs aren't buried under recommendations.
    this.state.queue.push(...tracks);
    this.push(true);
  }

  removeAt(i: number) {
    if (i < 0 || i >= this.state.queue.length || i === this.state.index) return;
    this.state.queue.splice(i, 1);
    if (i < this.state.index) this.state.index--;
    this.push(true);
  }

  move(from: number, to: number) {
    const q = this.state.queue;
    if (from === to || from < 0 || to < 0 || from >= q.length || to >= q.length) return;
    const cur = this.current;
    const [t] = q.splice(from, 1);
    q.splice(to, 0, t);
    this.state.index = cur ? q.indexOf(cur) : this.state.index;
    this.push(true);
  }

  clearUpcoming() {
    this.state.queue = this.state.queue.slice(0, this.state.index + 1);
    this.radioToken = undefined;
    this.push(true);
  }

  async toggleLike() {
    const t = this.current;
    if (!t) return false;
    const want = !this.state.liked;
    await this.music.like(t.id, want);
    this.state.liked = want;
    this.push(true);
    return want;
  }

  /** Keep a few recommendations queued after the last track (autoplay). Returns true if it added any. */
  private async topUpRadio(force = false): Promise<boolean> {
    if (!this.state.autoplay || this.fetchingRadio) return false;
    const remaining = this.state.queue.length - 1 - this.state.index;
    if (!force && remaining > 2) return false;
    const last = this.state.queue[this.state.queue.length - 1];
    if (!last) return false;
    this.fetchingRadio = true;
    try {
      let info;
      if (this.radioToken && this.radioSeed) info = await this.music.nextContinuation(this.radioToken);
      else {
        info = await this.music.next({ videoId: last.id, radio: true });
        this.radioSeed = last.id;
      }
      this.radioToken = info.continuation;
      const known = new Set(this.state.queue.map((t) => t.id));
      const fresh = info.tracks.filter((t) => !known.has(t.id));
      if (!fresh.length) return false;
      this.state.queue.push(...fresh);
      if (!this.state.source.endsWith("radio") && !this.state.source.includes("+ radio")) this.state.source = this.state.source ? `${this.state.source} + radio` : "Radio";
      this.push(true);
      return true;
    } catch {
      return false;
    } finally {
      this.fetchingRadio = false;
    }
  }

  // ---------- polling the real player ----------

  private ticking = false;
  private async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const s = await this.yt.state();
      if (!s) {
        this.state.ready = false;
        return;
      }
      this.state.ready = true;
      const cur = this.current;
      if (!cur) return this.push(false);
      const sinceLoad = Date.now() - this.loadedAt;
      this.state.ad = s.ad;
      if (s.ad) {
        this.state.buffering = false;
        return this.push(false);
      }
      if (s.id && s.id !== this.loadedId) {
        // YT Music moved on by itself (its own autoplay); put our track back.
        if (sinceLoad > 4000 && this.wantPlaying) await this.yt.load(this.loadedId, 0, true);
        return this.push(false);
      }
      if (s.ps && s.ps !== "OK" && sinceLoad > 2500 && s.id === this.loadedId) {
        this.state.error = `Can't play "${cur.title}" (${s.ps.toLowerCase().replace(/_/g, " ")})`;
        this.push(true);
        if (this.state.index < this.state.queue.length - 1) await this.next(true);
        return;
      }
      if (s.id === this.loadedId) {
        this.state.position = s.t || 0;
        if (s.d > 0) this.state.duration = s.d;
      }
      // Listening time for the stats page.
      const now = Date.now();
      if (s.s === 1 && s.id === this.loadedId && this.lastTick) this.onListen?.(cur, Math.min(2, (now - this.lastTick) / 1000), this.loadedAt);
      this.lastTick = now;
      // Sleep timer: fade out over the last 10 seconds, then pause.
      if (this.state.sleepAt) {
        const left = this.state.sleepAt - now;
        if (left <= 0) {
          await this.sleepNow();
          return;
        }
        if (left <= 10000 && !this.fading && this.state.playing) {
          this.fading = true;
          void this.yt.fade(0, left / 1000);
        }
      }
      // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
      this.state.buffering = s.s === 3 && this.wantPlaying;
      if (s.s === 1) this.state.playing = true;
      else if (s.s === 2 && sinceLoad > 1500) {
        // Paused outside Ember (e.g. Bluetooth headphones' pause): follow it.
        this.state.playing = false;
        this.wantPlaying = false;
      }
      const nearEnd = s.d > 0 && s.t >= s.d - 0.6;
      if (s.s === 0 && sinceLoad > 1500 && this.wantPlaying) {
        await this.next(true);
        return;
      }
      if (nearEnd && this.wantPlaying && s.s !== 1) {
        if (!this.stallSince) this.stallSince = Date.now();
        else if (Date.now() - this.stallSince > 1800) {
          this.stallSince = 0;
          await this.next(true);
          return;
        }
      } else this.stallSince = 0;
      if (this.state.autoplay && this.state.queue.length - 1 - this.state.index <= 1) void this.topUpRadio();
      this.push(false);
    } finally {
      this.ticking = false;
    }
  }
}
