// Turns YouTube Music's internal API (innertube, WEB_REMIX client) responses into Ember's simple shapes.
// The responses are deeply nested renderer trees whose layout shifts over time, so everything here
// searches for renderers by name instead of following fixed paths, and tolerates missing pieces.
import type { Account, Item, ItemKind, Page, PageHeader, Ref, Shelf, Track } from "./types.js";

type J = any; // eslint-disable-line @typescript-eslint/no-explicit-any

// ---------- small helpers ----------

export function text(t: J): string {
  if (!t) return "";
  if (typeof t === "string") return t;
  if (t.simpleText) return t.simpleText;
  if (Array.isArray(t.runs)) return t.runs.map((r: J) => r.text ?? "").join("");
  if (t.content) return String(t.content);
  return "";
}

const runsOf = (t: J): J[] => (t && Array.isArray(t.runs) ? t.runs : []);

/** First value under `key` anywhere in `o` (depth-first). */
export function find(o: J, key: string, depth = 0): J {
  if (!o || typeof o !== "object" || depth > 40) return undefined;
  if (Array.isArray(o)) {
    for (const v of o) {
      const r = find(v, key, depth + 1);
      if (r !== undefined) return r;
    }
    return undefined;
  }
  if (key in o) return o[key];
  for (const k in o) {
    const r = find(o[k], key, depth + 1);
    if (r !== undefined) return r;
  }
  return undefined;
}

/** Every value under `key` anywhere in `o`, without descending into matches. */
export function findAll(o: J, key: string, out: J[] = [], depth = 0): J[] {
  if (!o || typeof o !== "object" || depth > 40) return out;
  if (Array.isArray(o)) {
    for (const v of o) findAll(v, key, out, depth + 1);
    return out;
  }
  for (const k in o) {
    if (k === key) out.push(o[k]);
    else findAll(o[k], key, out, depth + 1);
  }
  return out;
}

export function parseDuration(s: string | undefined): number | undefined {
  if (!s || !/^\d+(:\d{1,2}){1,2}$/.test(s.trim())) return undefined;
  return s
    .trim()
    .split(":")
    .reduce((acc, p) => acc * 60 + Number(p), 0);
}

export function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60);
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Ask Google's image CDN for a bigger version of a thumbnail. */
export function upscale(url: string, size = 544): string {
  if (!url) return url;
  if (url.startsWith("//")) url = "https:" + url;
  if (/googleusercontent\.com|ggpht\.com/.test(url)) {
    if (/=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+[^&?#]*/, `=w${size}-h${size}-l90-rj`);
    if (/=s\d+/.test(url)) return url.replace(/=s\d+[^&?#]*/, `=s${size}`);
    return url;
  }
  return url;
}

/** Wide artist banners keep their aspect ratio. */
function upscaleBanner(url: string): string {
  if (/googleusercontent\.com/.test(url) && /=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+[^&?#]*/, "=w1600-h900-p-l90-rj");
  return url;
}

export function thumbOf(o: J, size = 544): string {
  const list = find(o, "thumbnails");
  if (!Array.isArray(list) || !list.length) return "";
  const best = list.reduce((a: J, b: J) => ((b.width ?? 0) > (a.width ?? 0) ? b : a), list[0]);
  return upscale(String(best.url ?? ""), size);
}

const pageTypeOf = (ep: J): string => ep?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType ?? "";

function kindFromPageType(pt: string, browseId = ""): ItemKind {
  if (pt.endsWith("_ALBUM")) return "album";
  if (pt.endsWith("_PLAYLIST")) return "playlist";
  if (pt.endsWith("_ARTIST") || pt.endsWith("_USER_CHANNEL") || pt.endsWith("_LIBRARY_ARTIST")) return "artist";
  if (pt.includes("PODCAST_SHOW")) return "podcast";
  if (pt.includes("NON_MUSIC_AUDIO_TRACK")) return "episode";
  if (browseId.startsWith("MPRE")) return "album";
  if (browseId.startsWith("VL") || browseId.startsWith("PL")) return "playlist";
  if (browseId.startsWith("UC")) return "artist";
  return "unknown";
}

function kindFromVideoType(t: string | undefined): ItemKind | undefined {
  if (!t) return undefined;
  if (t === "MUSIC_VIDEO_TYPE_ATV") return "song";
  if (t === "MUSIC_VIDEO_TYPE_PODCAST_EPISODE") return "episode";
  return "video";
}

const videoTypeOf = (o: J): string | undefined => find(o, "musicVideoType");

const SEP = /^\s*[•·]\s*$/;
const TYPE_WORDS = new Set(["song", "video", "album", "single", "ep", "playlist", "artist", "episode", "podcast", "profile", "station"]);
const isMetric = (s: string) => /\d/.test(s) && /(view|play|listener|subscriber|song|track|minute|hour|ripro|visual|brani)/i.test(s);

/** Artist / album refs and leftover text out of a subtitle's runs. */
function splitRuns(runs: J[]): { artists: Ref[]; album?: Ref; segments: string[]; typeWord?: string; owner?: Ref } {
  const artists: Ref[] = [];
  let album: Ref | undefined;
  let owner: Ref | undefined;
  for (const r of runs) {
    const ep = r.navigationEndpoint;
    const pt = pageTypeOf(ep);
    const id = ep?.browseEndpoint?.browseId;
    if (pt.endsWith("_ARTIST") || pt.endsWith("_LIBRARY_ARTIST")) artists.push({ name: r.text, id });
    else if (pt.endsWith("_USER_CHANNEL")) owner = { name: r.text, id };
    else if (pt.endsWith("_ALBUM")) album = { name: r.text, id };
  }
  const segments = runs
    .map((r) => String(r.text ?? ""))
    .join("")
    .split(" • ")
    .map((s) => s.trim())
    .filter(Boolean);
  let typeWord: string | undefined;
  if (segments.length && TYPE_WORDS.has(segments[0].toLowerCase())) typeWord = segments[0].toLowerCase();
  return { artists, album, segments, typeWord, owner };
}

/** Artists named only in text ("A, B & C"), for runs without links. */
function textArtists(segments: string[], typeWord?: string): Ref[] {
  const s = segments.slice(typeWord ? 1 : 0).find((x) => !isMetric(x) && !parseDuration(x) && !/^\d{4}$/.test(x));
  if (!s) return [];
  return s
    .split(/,\s*|\s+&\s+/)
    .map((n) => n.trim())
    .filter(Boolean)
    .map((name) => ({ name }));
}

function cleanSubtitle(segments: string[], kind: ItemKind, typeWord?: string): string {
  let segs = segments;
  if (typeWord && (kind === "song" || kind === "video" || kind === "artist" || kind === "playlist" || kind === "episode")) segs = segs.slice(1);
  return segs.join(" · ");
}

const isExplicit = (o: J) => JSON.stringify(o?.badges ?? o?.subtitleBadges ?? "").includes("EXPLICIT");

// ---------- items ----------

export function parseResponsiveItem(r: J): Item | null {
  if (!r) return null;
  if (r.musicItemRendererDisplayPolicy === "MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT") return null;
  const cols: J[] = (r.flexColumns ?? []).map((c: J) => c.musicResponsiveListItemFlexColumnRenderer?.text ?? {});
  if (!cols.length) return null;
  const title = text(cols[0]);
  if (!title) return null;
  const titleRun = runsOf(cols[0])[0] ?? {};
  const watch = titleRun.navigationEndpoint?.watchEndpoint ?? find(r.overlay, "watchEndpoint");
  const videoId: string | undefined = r.playlistItemData?.videoId ?? watch?.videoId;
  const browse = r.navigationEndpoint?.browseEndpoint;
  const subRuns = cols.slice(1).flatMap((c, i) => (i > 0 && runsOf(c).length ? [{ text: " • " }, ...runsOf(c)] : runsOf(c)));
  const { artists, album, segments, typeWord, owner } = splitRuns(subRuns);
  const fixed = text(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text);
  const duration = parseDuration(fixed) ?? parseDuration(segments.find((s) => parseDuration(s)));
  const thumb = thumbOf(r.thumbnail);

  if (videoId && !browse) {
    let kind: ItemKind = kindFromVideoType(videoTypeOf(r)) ?? (typeWord === "video" ? "video" : typeWord === "episode" ? "episode" : "song");
    if (!videoTypeOf(r) && !typeWord) {
      const t = find(r.thumbnail, "thumbnails")?.[0];
      if (t && t.width > t.height * 1.2) kind = "video";
    }
    const arts = artists.length ? artists : owner ? [owner] : textArtists(segments, typeWord);
    const segs = segments.filter((s) => !parseDuration(s));
    return {
      kind,
      id: videoId,
      title,
      subtitle: cleanSubtitle(segs, kind, typeWord),
      artists: arts,
      album,
      thumb,
      duration,
      playlistId: watch?.playlistId,
      setVideoId: r.playlistItemData?.playlistSetVideoId,
      explicit: isExplicit(r),
      meta: segs.find(isMetric),
    };
  }
  if (browse?.browseId) {
    const kind = kindFromPageType(pageTypeOf(r.navigationEndpoint), browse.browseId);
    const k: ItemKind = kind === "album" && (typeWord === "single" || typeWord === "ep") ? "single" : kind;
    return {
      kind: k,
      id: browse.browseId,
      title,
      subtitle: cleanSubtitle(segments, k, typeWord),
      artists: artists.length ? artists : k === "artist" ? [] : textArtists(segments, typeWord),
      thumb,
      playlistId: find(r.overlay, "watchPlaylistEndpoint")?.playlistId,
      explicit: isExplicit(r),
      meta: segments.find(isMetric),
    };
  }
  return null;
}

export function parseTwoRowItem(r: J): Item | null {
  if (!r) return null;
  const title = text(r.title);
  if (!title) return null;
  const nav = r.navigationEndpoint ?? runsOf(r.title)[0]?.navigationEndpoint;
  const { artists, segments, typeWord } = splitRuns(runsOf(r.subtitle));
  const thumb = thumbOf(r.thumbnailRenderer);
  const playlistId = find(r.thumbnailOverlay, "watchPlaylistEndpoint")?.playlistId;
  if (nav?.watchEndpoint?.videoId) {
    const kind = kindFromVideoType(videoTypeOf(r)) ?? (typeWord === "video" ? "video" : "song");
    return {
      kind,
      id: nav.watchEndpoint.videoId,
      title,
      subtitle: cleanSubtitle(segments, kind, typeWord),
      artists: artists.length ? artists : textArtists(segments, typeWord),
      thumb,
      playlistId: nav.watchEndpoint.playlistId,
      explicit: isExplicit(r),
      meta: segments.find(isMetric),
    };
  }
  const browseId = nav?.browseEndpoint?.browseId;
  if (!browseId) {
    // Mixes on the home page have only a watchPlaylistEndpoint.
    const wp = nav?.watchPlaylistEndpoint?.playlistId ?? playlistId;
    if (!wp) return null;
    return { kind: "playlist", id: "VL" + wp, title, subtitle: segments.join(" · "), artists, thumb, playlistId: wp };
  }
  const kind = kindFromPageType(pageTypeOf(nav), browseId);
  const k: ItemKind = kind === "album" && (typeWord === "single" || typeWord === "ep") ? "single" : kind;
  return {
    kind: k,
    id: browseId,
    title,
    subtitle: cleanSubtitle(segments, k, typeWord),
    artists: artists.length ? artists : k === "artist" || k === "playlist" ? [] : textArtists(segments, typeWord),
    thumb,
    playlistId,
    explicit: isExplicit(r),
    meta: segments.find((s) => /^\d{4}$/.test(s)) ?? segments.find(isMetric),
  };
}

/** A row of the queue / radio panel from the `next` endpoint. */
export function parsePanelVideo(p: J): Track | null {
  const r = p?.playlistPanelVideoRenderer ?? p?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
  if (!r?.videoId) return null;
  if (r.unplayableText) return null;
  const { artists, album, segments } = splitRuns(runsOf(r.longBylineText));
  const kind = (kindFromVideoType(videoTypeOf(r)) ?? "song") as Track["kind"];
  return {
    kind,
    id: r.videoId,
    title: text(r.title),
    subtitle: segments.filter((s) => !/^\d{4}$/.test(s)).join(" · "),
    artists: artists.length ? artists : textArtists([text(r.shortBylineText)]),
    album,
    thumb: thumbOf(r.thumbnail),
    duration: parseDuration(text(r.lengthText)),
    playlistId: r.navigationEndpoint?.watchEndpoint?.playlistId,
    explicit: isExplicit(r),
    meta: segments.find((s) => /^\d{4}$/.test(s)),
  };
}

function parseAnyItem(c: J): Item | null {
  if (c.musicResponsiveListItemRenderer) return parseResponsiveItem(c.musicResponsiveListItemRenderer);
  if (c.musicTwoRowItemRenderer) return parseTwoRowItem(c.musicTwoRowItemRenderer);
  if (c.playlistPanelVideoRenderer || c.playlistPanelVideoWrapperRenderer) return parsePanelVideo(c);
  if (c.musicMultiRowListItemRenderer) {
    const r = c.musicMultiRowListItemRenderer;
    const videoId = find(r.onTap ?? r.title, "videoId");
    if (!videoId) return null;
    return { kind: "episode", id: videoId, title: text(r.title), subtitle: text(r.subtitle), artists: [], thumb: thumbOf(r.thumbnail), duration: undefined };
  }
  return null;
}

const isTrack = (i: Item | null): i is Track => !!i && (i.kind === "song" || i.kind === "video" || i.kind === "episode");
const compact = (a: (Item | null)[]): Item[] => a.filter((x): x is Item => !!x);

function continuationOf(contents: J[] | undefined, shelf?: J): string | undefined {
  const last = contents?.[contents.length - 1];
  const tok = last?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
  if (tok) return tok;
  return shelf?.continuations?.[0]?.nextContinuationData?.continuation;
}

// ---------- shelves & pages ----------

function moreOf(ep: J): Shelf["more"] {
  const b = ep?.browseEndpoint;
  return b?.browseId ? { browseId: b.browseId, params: b.params } : undefined;
}

function shelfFrom(section: J, out: Shelf[], page: Page) {
  const k = Object.keys(section)[0];
  const s = section[k];
  if (!s) return;
  switch (k) {
    case "musicCarouselShelfRenderer": {
      const h = s.header?.musicCarouselShelfBasicHeaderRenderer ?? s.header?.musicCarouselShelfHeaderRenderer;
      const items = compact((s.contents ?? []).map(parseAnyItem));
      if (!items.length) return;
      const cards = (s.contents ?? []).filter((c: J) => c.musicTwoRowItemRenderer).length >= items.length / 2;
      out.push({ title: text(h?.title), layout: cards ? "cards" : "list", items, more: moreOf(runsOf(h?.title)[0]?.navigationEndpoint ?? h?.moreContentButton?.buttonRenderer?.navigationEndpoint) });
      return;
    }
    case "musicShelfRenderer": {
      const items = compact((s.contents ?? []).map(parseAnyItem));
      if (items.length) out.push({ title: text(s.title), layout: "list", items, more: moreOf(s.bottomEndpoint) });
      const c = continuationOf(s.contents, s);
      if (c && !page.continuation) page.continuation = c;
      return;
    }
    case "musicPlaylistShelfRenderer": {
      page.tracks = [...(page.tracks ?? []), ...compact((s.contents ?? []).map(parseAnyItem)).filter(isTrack)];
      page.continuation = continuationOf(s.contents, s);
      if (s.playlistId && page.header && !page.header.playlistId) page.header.playlistId = s.playlistId;
      return;
    }
    case "gridRenderer": {
      const items = compact((s.items ?? []).map(parseAnyItem));
      if (items.length) out.push({ title: text(s.header?.gridHeaderRenderer?.title), layout: items.every(isTrack) ? "list" : "cards", items });
      const c = continuationOf(s.items, s);
      if (c && !page.continuation) page.continuation = c;
      return;
    }
    case "itemSectionRenderer": {
      for (const c of s.contents ?? []) {
        if (c.musicResponsiveListItemRenderer || c.musicTwoRowItemRenderer) {
          const it = parseAnyItem(c);
          if (it) out.push({ title: "", layout: isTrack(it) ? "list" : "cards", items: [it] });
        } else shelfFrom(c, out, page);
      }
      return;
    }
    case "musicCardShelfRenderer": {
      const nav = runsOf(s.title)[0]?.navigationEndpoint ?? s.onTap;
      const { artists, segments, typeWord } = splitRuns(runsOf(s.subtitle));
      let top: Item | null = null;
      if (nav?.watchEndpoint?.videoId) {
        const kind = kindFromVideoType(videoTypeOf(s)) ?? (typeWord === "video" ? "video" : "song");
        top = { kind, id: nav.watchEndpoint.videoId, title: text(s.title), subtitle: cleanSubtitle(segments, kind, typeWord), artists, thumb: thumbOf(s.thumbnail), duration: parseDuration(segments.find((x) => parseDuration(x))) };
      } else if (nav?.browseEndpoint?.browseId) {
        const kind = kindFromPageType(pageTypeOf(nav), nav.browseEndpoint.browseId);
        top = { kind, id: nav.browseEndpoint.browseId, title: text(s.title), subtitle: cleanSubtitle(segments, kind, typeWord), artists, thumb: thumbOf(s.thumbnail) };
      }
      const rest = compact((s.contents ?? []).map(parseAnyItem));
      out.push({ title: "Top result", layout: "cards", items: top ? [top] : [] });
      if (rest.length) out.push({ title: "", layout: "list", items: rest });
      return;
    }
    case "musicDescriptionShelfRenderer":
      if (page.header && !page.header.description) page.header.description = text(s.description);
      return;
    default:
      return;
  }
}

/** Joins runs of untitled single-item shelves (search results come one per section). */
function mergeShelves(shelves: Shelf[]): Shelf[] {
  const out: Shelf[] = [];
  for (const s of shelves) {
    const prev = out[out.length - 1];
    if (prev && !s.title && s.layout === prev.layout && (!prev.title || prev.title === "Results") && prev.title !== "Top result") {
      prev.items.push(...s.items);
      prev.title = prev.title || "";
    } else out.push({ ...s, items: [...s.items] });
  }
  return out.filter((s) => s.items.length);
}

function parseHeader(resp: J, browseId: string): PageHeader | undefined {
  const editable = find(resp, "musicEditablePlaylistDetailHeaderRenderer");
  const h = find(resp, "musicResponsiveHeaderRenderer") ?? find(resp, "musicDetailHeaderRenderer");
  if (h) {
    const kind: PageHeader["kind"] = browseId.startsWith("MPRE") ? "album" : "playlist";
    const strap = splitRuns(runsOf(h.straplineTextOne));
    const sub = splitRuns(runsOf(h.subtitle));
    const play = find(h.buttons ?? h.menu, "watchPlaylistEndpoint")?.playlistId;
    const toggle = find(h.buttons, "toggleButtonRenderer");
    const desc = h.description?.musicDescriptionShelfRenderer ? text(h.description.musicDescriptionShelfRenderer.description) : text(h.description);
    return {
      kind,
      title: text(h.title),
      subtitle: text(h.subtitle),
      second: text(h.secondSubtitle),
      description: desc,
      thumb: thumbOf(h.thumbnail, 1200),
      artists: strap.artists.length ? strap.artists : strap.owner ? [strap.owner] : sub.artists.length ? sub.artists : text(h.straplineTextOne) ? [{ name: text(h.straplineTextOne) }] : [],
      playlistId: play ?? (browseId.startsWith("VL") ? browseId.slice(2) : undefined),
      editable: !!editable,
      saved: toggle ? !!toggle.isToggled : undefined,
    };
  }
  const a = find(resp, "musicImmersiveHeaderRenderer") ?? find(resp, "musicVisualHeaderRenderer");
  if (a) {
    const sub = a.subscriptionButton?.subscribeButtonRenderer;
    return {
      kind: "artist",
      title: text(a.title),
      subtitle: text(a.monthlyListenerCount) || text(sub?.longSubscriberCountText),
      second: "",
      description: text(a.description),
      thumb: upscaleBanner(String((find(a.thumbnail ?? a.foregroundThumbnail, "thumbnails") ?? []).slice(-1)[0]?.url ?? "")),
      artists: [],
      shufflePlaylistId: find(a.playButton, "playlistId"),
      radioPlaylistId: find(a.startRadioButton, "playlistId"),
      channelId: sub?.channelId ?? browseId,
      subscribed: sub?.subscribed,
      subscribers: text(sub?.shortSubscriberCountText),
    };
  }
  return undefined;
}

/** Any `browse` response: home, explore, album, playlist, artist, library pages. */
export function parseBrowse(resp: J, browseId = ""): Page {
  const page: Page = { shelves: [] };
  page.header = parseHeader(resp, browseId);
  const raw: Shelf[] = [];
  for (const list of findAll(resp.contents, "sectionListRenderer")) {
    for (const section of list.contents ?? []) shelfFrom(section, raw, page);
    const c = list.continuations?.[0]?.nextContinuationData?.continuation;
    if (c && !page.continuation && !page.tracks) page.continuation = c;
  }
  const chips = find(resp.contents, "chipCloudRenderer")?.chips;
  if (Array.isArray(chips))
    page.chips = chips
      .map((c: J) => c.chipCloudChipRenderer)
      .filter((c: J) => c?.navigationEndpoint?.browseEndpoint?.params || c?.navigationEndpoint?.searchEndpoint?.params)
      .map((c: J) => ({ title: text(c.text), params: c.navigationEndpoint.browseEndpoint?.params ?? c.navigationEndpoint.searchEndpoint?.params }));
  page.shelves = mergeShelves(raw);

  // Albums list their tracks in a plain musicShelf; promote it and fill in what rows leave out.
  if (page.header?.kind === "album" && !page.tracks) {
    const i = page.shelves.findIndex((s) => s.layout === "list" && s.items.some(isTrack));
    if (i >= 0) {
      page.tracks = page.shelves[i].items.filter(isTrack);
      page.shelves.splice(i, 1);
    }
  }
  if (page.header && page.tracks) {
    const h = page.header;
    for (const t of page.tracks) {
      if (h.kind === "album") {
        if (!t.thumb) t.thumb = h.thumb;
        if (!t.album) t.album = { name: h.title, id: browseId };
        if (!t.artists.length) t.artists = h.artists;
        if (!h.playlistId && t.playlistId) h.playlistId = t.playlistId;
      }
    }
  }
  return page;
}

/** Continuation of a playlist / library list / home feed. */
export function parseContinuation(resp: J): { tracks: Track[]; shelves: Shelf[]; continuation?: string } {
  const page: Page = { shelves: [], tracks: [] };
  const raw: Shelf[] = [];
  const actions = findAll(resp, "appendContinuationItemsAction");
  for (const a of actions) {
    const items = a.continuationItems ?? [];
    page.tracks!.push(...compact(items.map(parseAnyItem)).filter(isTrack));
    const c = continuationOf(items);
    if (c) page.continuation = c;
  }
  const cc = resp.continuationContents;
  if (cc) {
    const k = Object.keys(cc)[0];
    const s = cc[k];
    if (k === "sectionListContinuation") for (const section of s.contents ?? []) shelfFrom(section, raw, page);
    else {
      const list = s.contents ?? s.items ?? [];
      const items = compact(list.map(parseAnyItem));
      page.tracks!.push(...items.filter(isTrack));
      if (items.some((i) => !isTrack(i))) raw.push({ title: "", layout: "cards", items: items.filter((i) => !isTrack(i)) });
    }
    const c = s.continuations?.[0]?.nextContinuationData?.continuation ?? s.continuations?.[0]?.nextRadioContinuationData?.continuation ?? continuationOf(s.contents ?? s.items);
    if (c) page.continuation = c;
  }
  return { tracks: page.tracks ?? [], shelves: mergeShelves(raw), continuation: page.continuation };
}

export function parseSearch(resp: J): Page {
  const page = parseBrowse(resp, "");
  delete page.header;
  return page;
}

export interface NextInfo {
  tracks: Track[];
  continuation?: string;
  lyricsId?: string;
  relatedId?: string;
  likeStatus?: string;
}

/** The `next` endpoint: the up-next queue (radio), lyrics/related tab ids and like status. */
export function parseNext(resp: J): NextInfo {
  const panel = find(resp, "playlistPanelRenderer") ?? resp.continuationContents?.playlistPanelContinuation;
  const tracks = ((panel?.contents ?? []) as J[]).map(parsePanelVideo).filter((t): t is Track => !!t);
  const continuation = panel?.continuations?.[0]?.nextRadioContinuationData?.continuation ?? panel?.continuations?.[0]?.nextContinuationData?.continuation;
  const tabs: J[] = find(resp, "watchNextTabbedResultsRenderer")?.tabs ?? [];
  const ids = tabs.map((t) => t.tabRenderer?.endpoint?.browseEndpoint?.browseId).filter(Boolean) as string[];
  return {
    tracks,
    continuation,
    lyricsId: ids.find((i) => i.startsWith("MPLY")),
    relatedId: ids.find((i) => i.startsWith("MPTR")),
    likeStatus: find(resp.playerOverlays, "likeStatus"),
  };
}

export function parseLyricsBrowse(resp: J): { text: string; source: string } | null {
  const d = find(resp, "musicDescriptionShelfRenderer");
  if (!d) return null;
  const t = text(d.description);
  return t ? { text: t, source: text(d.footer) } : null;
}

export function parseAccount(resp: J): Account {
  const h = find(resp, "activeAccountHeaderRenderer");
  if (!h) return { signedIn: false };
  return { signedIn: true, name: text(h.accountName), handle: text(h.channelHandle), photo: thumbOf(h.accountPhoto, 120) };
}

/** Search suggestions: plain query strings. */
export function parseSuggestions(resp: J): string[] {
  return findAll(resp, "searchSuggestionRenderer")
    .map((s: J) => text(s.suggestion))
    .filter(Boolean)
    .slice(0, 8);
}

export const isTrackItem = isTrack;
