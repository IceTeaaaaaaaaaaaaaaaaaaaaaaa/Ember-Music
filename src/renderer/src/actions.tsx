// What the UI can do: play things, like, edit playlists, build context menus.
import { Disc3, Heart, HeartOff, ListEnd, ListPlus, ListStart, Link2, Mic2, Play, Plus, Radio, Shuffle, Trash2, UserRound, Pencil, ThumbsDown, BookmarkPlus, BookmarkMinus } from "lucide-react";
import type { Item, Track } from "../../core/types";
import { call, errText } from "./api";
import { appStore, nav, toast, MenuItem, playerStore } from "./store";

export const isTrack = (i: Item): i is Track => i.kind === "song" || i.kind === "video" || i.kind === "episode";
export const artistLine = (i: Item) => (i.artists.length ? i.artists.map((a) => a.name).join(", ") : i.subtitle);

const run = async (p: Promise<unknown>, ok?: string) => {
  try {
    await p;
    if (ok) toast(ok);
    return true;
  } catch (e) {
    toast(errText(e), "error");
    return false;
  }
};

export function playTracks(tracks: Track[], index = 0, source = "", shuffle = false) {
  return run(call("playList", tracks, index, source, shuffle));
}

export function playRadio(t: Track, source?: string) {
  return run(call("playRadio", t, source));
}

/** Play a card from a shelf: songs start their radio, collections play from the start. */
export async function playItem(item: Item, shuffle = false) {
  if (isTrack(item)) return playRadio(item);
  try {
    if (item.kind === "artist") {
      const page = await call("browse", item.id);
      const pid = shuffle ? page.header?.shufflePlaylistId ?? page.header?.radioPlaylistId : page.header?.radioPlaylistId ?? page.header?.shufflePlaylistId;
      if (pid) return run(call("playPlaylistId", pid, item.title));
      return toast("Nothing to play for this artist yet", "info");
    }
    if (item.playlistId) return run(call("playPlaylistId", item.playlistId, item.title, shuffle));
    const page = item.kind === "playlist" ? await call("playlist", item.id) : await call("browse", item.id);
    if (page.tracks?.length) return playTracks(page.tracks, 0, item.title, shuffle);
    if (page.header?.playlistId) return run(call("playPlaylistId", page.header.playlistId, item.title, shuffle));
    toast("Nothing playable here", "info");
  } catch (e) {
    toast(errText(e), "error");
  }
}

async function tracksOf(item: Item): Promise<Track[]> {
  if (isTrack(item)) return [item];
  const page = item.kind === "playlist" ? await call("playlist", item.id) : await call("browse", item.id);
  return page.tracks ?? [];
}

export async function queueItem(item: Item, next: boolean) {
  try {
    const tracks = await tracksOf(item);
    if (!tracks.length) return toast("Nothing to queue", "info");
    await call(next ? "addNext" : "addToQueue", tracks);
    toast(next ? (tracks.length > 1 ? `${tracks.length} songs play next` : "Plays next") : tracks.length > 1 ? `Added ${tracks.length} songs to the queue` : "Added to queue");
  } catch (e) {
    toast(errText(e), "error");
  }
}

export function needSignIn(): boolean {
  if (appStore.get().account.signedIn) return false;
  toast("Sign in to YouTube Music to save to your library", "info", { label: "Sign in", run: () => void signIn() });
  return true;
}

export async function signIn() {
  try {
    const a = await call("signIn");
    appStore.set({ account: a });
    if (a.signedIn) {
      toast(`Connected as ${a.name ?? "you"}`);
      void refreshLibrary();
    }
  } catch (e) {
    toast(errText(e), "error");
  }
}

export async function refreshLibrary() {
  try {
    const [ids, playlists] = await Promise.all([call<string[]>("likedIds"), call<Item[]>("playlists", true)]);
    appStore.set({ liked: new Set(ids), playlists });
  } catch {
    /* signed out */
  }
}

export async function setLiked(id: string, on: boolean) {
  if (needSignIn()) return;
  try {
    const ids = await call<string[]>("like", id, on);
    appStore.set({ liked: new Set(ids) });
    toast(on ? "Added to Liked songs" : "Removed from Liked songs");
  } catch (e) {
    toast(errText(e), "error");
  }
}

export function isLiked(id: string) {
  return appStore.get().liked.has(id) || (playerStore.get().queue[playerStore.get().index]?.id === id && playerStore.get().liked);
}

export function newPlaylist(videoIds: string[] = []) {
  if (needSignIn()) return;
  appStore.set({
    dialog: {
      title: "New playlist",
      label: "Name",
      value: "",
      confirm: "Create",
      onSubmit: async (name) => {
        if (!name.trim()) return;
        const ok = await run(call("createPlaylist", name.trim(), videoIds), videoIds.length ? `Created “${name.trim()}” with ${videoIds.length} song${videoIds.length > 1 ? "s" : ""}` : `Created “${name.trim()}”`);
        if (ok) void refreshLibrary();
      },
    },
  });
}

export async function addToPlaylist(p: Item, item: Item) {
  try {
    const ids = (await tracksOf(item)).map((t) => t.id);
    await call("addToPlaylist", p.id, ids);
    toast(`Added to ${p.title}`);
  } catch (e) {
    toast(errText(e), "error");
  }
}

function playlistSubmenu(item: Item): MenuItem[] {
  const own = appStore.get().playlists.filter((p) => p.id !== "VLLM" && p.id !== "VLSE");
  return [
    { label: "New playlist…", icon: <Plus size={16} />, onClick: () => void tracksOf(item).then((t) => newPlaylist(t.map((x) => x.id))) },
    ...(own.length ? [{ separator: true }] : []),
    ...own.slice(0, 40).map((p) => ({ label: p.title, onClick: () => void addToPlaylist(p, item) })),
  ];
}

export const shareUrl = (i: Item) =>
  isTrack(i) ? `https://music.youtube.com/watch?v=${i.id}` : i.kind === "artist" ? `https://music.youtube.com/channel/${i.id}` : i.id.startsWith("VL") ? `https://music.youtube.com/playlist?list=${i.id.slice(2)}` : `https://music.youtube.com/browse/${i.id}`;

export interface MenuContext {
  /** Playlist the row lives in, when the user can edit it. */
  editablePlaylist?: string;
  onRemoved?: () => void;
  list?: Track[];
  index?: number;
  source?: string;
}

export function itemMenu(item: Item, ctx: MenuContext = {}): MenuItem[] {
  const signedIn = appStore.get().account.signedIn;
  const items: MenuItem[] = [];
  if (isTrack(item)) {
    items.push(
      { label: "Play", icon: <Play size={16} />, onClick: () => void (ctx.list ? playTracks(ctx.list, ctx.index ?? 0, ctx.source) : playRadio(item)) },
      { label: "Play next", icon: <ListStart size={16} />, onClick: () => void queueItem(item, true) },
      { label: "Add to queue", icon: <ListEnd size={16} />, onClick: () => void queueItem(item, false) },
      { label: "Start radio", icon: <Radio size={16} />, onClick: () => void playRadio(item) },
      { separator: true },
      isLiked(item.id)
        ? { label: "Remove from Liked songs", icon: <HeartOff size={16} />, onClick: () => void setLiked(item.id, false) }
        : { label: "Add to Liked songs", icon: <Heart size={16} />, onClick: () => void setLiked(item.id, true) },
      { label: "Add to playlist", icon: <ListPlus size={16} />, submenu: () => (signedIn ? playlistSubmenu(item) : [{ label: "Sign in to use playlists", onClick: () => void signIn() }]) },
    );
    if (ctx.editablePlaylist)
      items.push({
        label: "Remove from this playlist",
        icon: <Trash2 size={16} />,
        danger: true,
        onClick: () =>
          void run(call("removeFromPlaylist", ctx.editablePlaylist, [{ id: item.id, setVideoId: item.setVideoId }]), "Removed from playlist").then((ok) => ok && ctx.onRemoved?.()),
      });
    items.push({ separator: true });
    if (item.album?.id) items.push({ label: "Go to album", icon: <Disc3 size={16} />, onClick: () => nav({ name: "browse", id: item.album!.id! }) });
    const art = item.artists.find((a) => a.id);
    if (art) items.push({ label: "Go to artist", icon: <UserRound size={16} />, onClick: () => nav({ name: "browse", id: art.id! }) });
    items.push({ label: "Lyrics", icon: <Mic2 size={16} />, onClick: () => void playRadio(item).then(() => appStore.set({ nowPlaying: true })) });
    if (signedIn) items.push({ label: "Dislike", icon: <ThumbsDown size={16} />, onClick: () => void run(call("dislike", item.id), "Got it. You'll hear it less.") });
  } else {
    items.push(
      { label: "Play", icon: <Play size={16} />, onClick: () => void playItem(item) },
      { label: "Shuffle", icon: <Shuffle size={16} />, onClick: () => void playItem(item, true) },
    );
    if (item.kind !== "artist") {
      items.push(
        { label: "Play next", icon: <ListStart size={16} />, onClick: () => void queueItem(item, true) },
        { label: "Add to queue", icon: <ListEnd size={16} />, onClick: () => void queueItem(item, false) },
        { label: "Add to playlist", icon: <ListPlus size={16} />, submenu: () => (signedIn ? playlistSubmenu(item) : [{ label: "Sign in to use playlists", onClick: () => void signIn() }]) },
      );
      const pid = item.playlistId ?? (item.id.startsWith("VL") ? item.id.slice(2) : undefined);
      if (signedIn && pid) {
        const inLib = appStore.get().playlists.some((p) => p.id === item.id);
        items.push(
          inLib
            ? { label: "Remove from library", icon: <BookmarkMinus size={16} />, onClick: () => void run(call("savePlaylist", pid, false), "Removed from library").then(refreshLibrary) }
            : { label: "Save to library", icon: <BookmarkPlus size={16} />, onClick: () => void run(call("savePlaylist", pid, true), "Saved to library").then(refreshLibrary) },
        );
      }
    }
    items.push({ separator: true });
    const art = item.artists.find((a) => a.id);
    if (art && item.kind !== "artist") items.push({ label: "Go to artist", icon: <UserRound size={16} />, onClick: () => nav({ name: "browse", id: art.id! }) });
  }
  items.push({ label: "Copy link", icon: <Link2 size={16} />, onClick: () => void call("copy", shareUrl(item)).then(() => toast("Link copied")) });
  return items;
}

export function playlistOwnerMenu(id: string, title: string, after: () => void): MenuItem[] {
  return [
    {
      label: "Rename…",
      icon: <Pencil size={16} />,
      onClick: () =>
        appStore.set({
          dialog: { title: "Rename playlist", label: "Name", value: title, confirm: "Rename", onSubmit: (v) => void run(call("renamePlaylist", id, v.trim()), "Renamed").then(() => (refreshLibrary(), after())) },
        }),
    },
    {
      label: "Delete playlist",
      icon: <Trash2 size={16} />,
      danger: true,
      onClick: () =>
        appStore.set({
          dialog: {
            title: `Delete “${title}”?`,
            label: "",
            value: "",
            confirm: "Delete",
            onSubmit: () => void run(call("deletePlaylist", id), "Playlist deleted").then(() => (refreshLibrary(), nav({ name: "library", tab: "playlists" }))),
          },
        }),
    },
  ];
}

export async function openLyrics() {
  appStore.set({ nowPlaying: true, karaoke: false });
}
