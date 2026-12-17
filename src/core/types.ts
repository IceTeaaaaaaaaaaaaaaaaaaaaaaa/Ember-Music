// Shared data shapes: what the YT Music parser produces and what the UI, player and MCP server use.

export type ItemKind = "song" | "video" | "album" | "single" | "playlist" | "artist" | "podcast" | "episode" | "unknown";

export interface Ref {
  name: string;
  id?: string;
}

export interface Item {
  kind: ItemKind;
  /** videoId for songs/videos, browseId for albums/playlists/artists. */
  id: string;
  title: string;
  /** Short line under the title, e.g. "Daft Punk • 2013". */
  subtitle: string;
  artists: Ref[];
  album?: Ref;
  thumb: string;
  /** Seconds, when known. */
  duration?: number;
  /** Playlist the item belongs to / plays (watchPlaylistEndpoint or the album's OLAK… id). */
  playlistId?: string;
  /** Position inside the user's playlist, needed to remove it. */
  setVideoId?: string;
  explicit?: boolean;
  /** Plays / views / year etc. that don't fit elsewhere. */
  meta?: string;
}

export type Track = Item & { kind: "song" | "video" | "episode" };

export interface Shelf {
  title: string;
  /** cards = horizontal carousel or grid of tiles; list = rows of tracks. */
  layout: "cards" | "list";
  items: Item[];
  more?: { browseId: string; params?: string };
}

export interface PageHeader {
  kind: "album" | "playlist" | "artist" | "plain";
  title: string;
  subtitle: string;
  second: string;
  description: string;
  thumb: string;
  artists: Ref[];
  /** Plays the whole page (album/playlist id without the VL prefix). */
  playlistId?: string;
  /** Artist pages: shuffle and radio playlists. */
  shufflePlaylistId?: string;
  radioPlaylistId?: string;
  /** Artist channel id, for subscribing. */
  channelId?: string;
  subscribed?: boolean;
  subscribers?: string;
  /** True for playlists the signed-in user owns. */
  editable?: boolean;
  /** Album/playlist saved to the library. */
  saved?: boolean;
}

export interface Page {
  header?: PageHeader;
  /** Album/playlist track list. */
  tracks?: Track[];
  shelves: Shelf[];
  /** Continuation token for more tracks (long playlists) or more shelves (home). */
  continuation?: string;
  chips?: { title: string; params: string }[];
}

export interface LyricLine {
  /** Start time in seconds. */
  t: number;
  text: string;
}

export interface Lyrics {
  synced: LyricLine[] | null;
  plain: string | null;
  source: string;
}

export interface Account {
  signedIn: boolean;
  name?: string;
  handle?: string;
  photo?: string;
}

export type RepeatMode = "off" | "all" | "one";

export interface PlayerState {
  queue: Track[];
  index: number;
  /** Order in which queue indices play when shuffle is on. */
  shuffle: boolean;
  repeat: RepeatMode;
  autoplay: boolean;
  playing: boolean;
  buffering: boolean;
  ad: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  liked: boolean;
  vocalReducer: boolean;
  /** Where the queue came from, shown above it ("Playing from …"). */
  source: string;
  ready: boolean;
  error: string;
  /** Sleep timer: epoch ms when playback stops (0 = off), or stop when the current song ends. */
  sleepAt: number;
  sleepEnd: boolean;
}
