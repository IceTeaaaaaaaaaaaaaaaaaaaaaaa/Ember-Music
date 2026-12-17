// Typed YouTube Music operations on top of the bridge: pages, search, radio, library and edits.
import type { YTEngine } from "../core/engine.js";
import { parseBrowse, parseContinuation, parseNext, parseSearch, parseSuggestions, parseLyricsBrowse, NextInfo } from "../core/parse.js";
import type { Item, Lyrics, Page, Track } from "../core/types.js";
import { fetchSyncedLyrics, toLyrics } from "../core/lyrics.js";

export const SEARCH_FILTERS: Record<string, string> = {
  songs: "EgWKAQIIAWoSEAMQBRAEEAkQChAVEA4QEBAR",
  videos: "EgWKAQIQAWoSEAMQBRAEEAkQChAVEA4QEBAR",
  albums: "EgWKAQIYAWoSEAMQBRAEEAkQChAVEA4QEBAR",
  artists: "EgWKAQIgAWoSEAMQBRAEEAkQChAVEA4QEBAR",
  playlists: "EgeKAQQoAEABahIQAxAFEAQQCRAKEBUQDhAQEBE%3D",
};

const NOT_SIGNED_IN = "Sign in to YouTube Music first (Settings → Account).";

export class Music {
  private lyricsCache = new Map<string, Lyrics>();
  private nextCache = new Map<string, NextInfo>();
  likedIds = new Set<string>();
  private playlistsCache: Item[] | null = null;

  constructor(readonly yt: YTEngine) {}

  get signedIn() {
    return this.yt.account.signedIn;
  }

  private needAuth() {
    if (!this.signedIn) throw new Error(NOT_SIGNED_IN);
  }

  async browse(browseId: string, params?: string): Promise<Page> {
    const resp = await this.yt.call("browse", params ? { browseId, params } : { browseId });
    const page = parseBrowse(resp, browseId);
    if (browseId === "VLLM" && page.tracks) for (const t of page.tracks) this.likedIds.add(t.id);
    return page;
  }

  home() {
    return this.browse("FEmusic_home");
  }

  async more(token: string): Promise<ReturnType<typeof parseContinuation>> {
    const resp = await this.yt.call("browse", { continuation: token }, `&ctoken=${encodeURIComponent(token)}&continuation=${encodeURIComponent(token)}&type=next`);
    return parseContinuation(resp);
  }

  /** A playlist page with every track (follows continuations up to `max`). */
  async fullPlaylist(browseId: string, max = 1000): Promise<Page> {
    const page = await this.browse(browseId);
    let tok = page.continuation;
    while (tok && (page.tracks?.length ?? 0) < max) {
      const c = await this.more(tok);
      page.tracks = [...(page.tracks ?? []), ...c.tracks];
      tok = c.continuation && c.continuation !== tok ? c.continuation : undefined;
    }
    page.continuation = tok;
    return page;
  }

  async search(query: string, filter?: string): Promise<Page> {
    const params = filter ? SEARCH_FILTERS[filter] : undefined;
    const resp = await this.yt.call("search", params ? { query, params: decodeURIComponent(params) } : { query });
    return parseSearch(resp);
  }

  async suggest(input: string): Promise<string[]> {
    if (!input.trim()) return [];
    try {
      return parseSuggestions(await this.yt.call("music/get_search_suggestions", { input }));
    } catch {
      return [];
    }
  }

  /** The up-next radio for a song or a playlist: YouTube Music's own recommendation "algorithm". */
  async next(opts: { videoId?: string; playlistId?: string; radio?: boolean }): Promise<NextInfo> {
    const body: Record<string, unknown> = { isAudioOnly: true, enablePersistentPlaylistPanel: true, tunerSettingValue: "AUTOMIX_SETTING_NORMAL" };
    if (opts.videoId) body.videoId = opts.videoId;
    if (opts.playlistId) body.playlistId = opts.playlistId;
    else if (opts.radio && opts.videoId) {
      body.playlistId = "RDAMVM" + opts.videoId;
      body.params = "wAEB";
    }
    const info = parseNext(await this.yt.call("next", body));
    if (opts.videoId && !opts.playlistId) this.nextCache.set(opts.videoId, info);
    return info;
  }

  async nextContinuation(token: string): Promise<NextInfo> {
    return parseNext(await this.yt.call("next", { continuation: token, isAudioOnly: true, enablePersistentPlaylistPanel: true }));
  }

  /** Like status + lyrics id of one song (cached). */
  async songInfo(videoId: string): Promise<NextInfo> {
    const c = this.nextCache.get(videoId);
    if (c) return c;
    return this.next({ videoId });
  }

  async lyrics(track: Track): Promise<Lyrics> {
    const cached = this.lyricsCache.get(track.id);
    if (cached) return cached;
    const ytPlain = (async () => {
      try {
        const info = await this.songInfo(track.id);
        if (!info.lyricsId) return null;
        return parseLyricsBrowse(await this.yt.call("browse", { browseId: info.lyricsId }));
      } catch {
        return null;
      }
    })();
    const [rec, plain] = await Promise.all([track.kind === "episode" ? Promise.resolve(undefined) : fetchSyncedLyrics(track), ytPlain]);
    const out = toLyrics(rec, plain);
    this.lyricsCache.set(track.id, out);
    if (this.lyricsCache.size > 200) this.lyricsCache.delete(this.lyricsCache.keys().next().value!);
    return out;
  }

  // ---------- library ----------

  async likedSongs(): Promise<Page> {
    this.needAuth();
    const p = await this.fullPlaylist("VLLM", 2000);
    this.likedIds = new Set((p.tracks ?? []).map((t) => t.id));
    return p;
  }

  async loadLikedIds() {
    if (!this.signedIn) return;
    try {
      await this.likedSongs();
    } catch {
      /* not fatal */
    }
  }

  async libraryPlaylists(force = false): Promise<Item[]> {
    if (!this.signedIn) return [];
    if (this.playlistsCache && !force) return this.playlistsCache;
    const p = await this.browse("FEmusic_liked_playlists");
    const items = p.shelves.flatMap((s) => s.items).filter((i) => i.kind === "playlist");
    this.playlistsCache = items;
    return items;
  }

  async like(videoId: string, like: boolean) {
    this.needAuth();
    await this.yt.call(like ? "like/like" : "like/removelike", { target: { videoId } });
    if (like) this.likedIds.add(videoId);
    else this.likedIds.delete(videoId);
    const c = this.nextCache.get(videoId);
    if (c) c.likeStatus = like ? "LIKE" : "INDIFFERENT";
  }

  async dislike(videoId: string) {
    this.needAuth();
    await this.yt.call("like/dislike", { target: { videoId } });
    this.likedIds.delete(videoId);
  }

  async isLiked(videoId: string): Promise<boolean> {
    if (this.likedIds.has(videoId)) return true;
    if (!this.signedIn) return false;
    try {
      return (await this.songInfo(videoId)).likeStatus === "LIKE";
    } catch {
      return false;
    }
  }

  async createPlaylist(title: string, videoIds: string[] = [], description = ""): Promise<string> {
    this.needAuth();
    const r = await this.yt.call("playlist/create", { title, description, privacyStatus: "PRIVATE", videoIds });
    this.playlistsCache = null;
    return String(r.playlistId ?? "");
  }

  async addToPlaylist(playlistId: string, videoIds: string[]) {
    this.needAuth();
    const id = playlistId.replace(/^VL/, "");
    await this.yt.call("browse/edit_playlist", {
      playlistId: id,
      actions: videoIds.map((v) => ({ action: "ACTION_ADD_VIDEO", addedVideoId: v, dedupeOption: "DEDUPE_OPTION_SKIP" })),
    });
  }

  async removeFromPlaylist(playlistId: string, tracks: { id: string; setVideoId?: string }[]) {
    this.needAuth();
    await this.yt.call("browse/edit_playlist", {
      playlistId: playlistId.replace(/^VL/, ""),
      actions: tracks.map((t) => ({ action: "ACTION_REMOVE_VIDEO", setVideoId: t.setVideoId, removedVideoId: t.id })),
    });
  }

  async renamePlaylist(playlistId: string, name: string) {
    this.needAuth();
    await this.yt.call("browse/edit_playlist", { playlistId: playlistId.replace(/^VL/, ""), actions: [{ action: "ACTION_SET_PLAYLIST_NAME", playlistName: name }] });
    this.playlistsCache = null;
  }

  async deletePlaylist(playlistId: string) {
    this.needAuth();
    await this.yt.call("playlist/delete", { playlistId: playlistId.replace(/^VL/, "") });
    this.playlistsCache = null;
  }

  /** Save / remove an album or someone else's playlist in the library. */
  async savePlaylist(playlistId: string, save: boolean) {
    this.needAuth();
    await this.yt.call(save ? "like/like" : "like/removelike", { target: { playlistId: playlistId.replace(/^VL/, "") } });
    this.playlistsCache = null;
  }

  async subscribe(channelId: string, on: boolean) {
    this.needAuth();
    await this.yt.call(on ? "subscription/subscribe" : "subscription/unsubscribe", { channelIds: [channelId] });
  }
}
