// MCP server: lets AI agents (Claude Code, Claude Desktop, …) search, play, queue and build playlists.
// Streamable HTTP on 127.0.0.1 only; the random token in the path is the credential.
import http from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import type { Item, Track } from "../core/types.js";
import { formatTime, isTrackItem } from "../core/parse.js";
import { Music } from "./music.js";
import { Player } from "./player.js";

const INSTRUCTIONS = `Ember Music is the user's YouTube Music player.
- Songs are identified by an 11-character videoId; albums (MPREb_…), playlists (VL…/PL…) and artists (UC…) by a browseId.
- search finds songs, albums, artists and playlists. play_song starts a song followed by YouTube Music's radio for it.
- Queue tools act on the live queue the user hears. Prefer queue_add over play when the user is already listening.
- Library edits (like, playlists) need the user to be signed in to YouTube Music in the app.`;

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const json = (v: unknown) => text(JSON.stringify(v, null, 2));
const fail = (e: unknown) => ({ content: [{ type: "text" as const, text: `Error: ${e instanceof Error ? e.message : String(e)}` }], isError: true });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const wrap = <A>(fn: (a: A) => Promise<any>) => async (a: A) => {
  try {
    return await fn(a);
  } catch (e) {
    return fail(e);
  }
};

const brief = (i: Item) => ({
  kind: i.kind,
  id: i.id,
  title: i.title,
  artists: i.artists.map((a) => a.name).join(", "),
  ...(i.album ? { album: i.album.name } : {}),
  ...(i.duration ? { duration: formatTime(i.duration) } : {}),
  ...(i.subtitle && !i.artists.length ? { subtitle: i.subtitle } : {}),
});

export function createServer(music: Music, player: Player): McpServer {
  const server = new McpServer({ name: "ember-music", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  const ro = { readOnlyHint: true, openWorldHint: true };

  const songById = async (videoId: string): Promise<Track> => {
    const info = await music.next({ videoId });
    const t = info.tracks.find((x) => x.id === videoId) ?? info.tracks[0];
    if (!t) throw new Error(`No song with id ${videoId}`);
    return t;
  };

  server.registerTool(
    "now_playing",
    { title: "Now playing", description: "The current song, position, play state, volume, shuffle/repeat and the next few songs in the queue.", annotations: ro },
    wrap(async () => {
      const s = player.state;
      const cur = player.current;
      return json({
        playing: s.playing,
        song: cur ? brief(cur) : null,
        position: formatTime(s.position),
        duration: formatTime(s.duration),
        liked: s.liked,
        volume: Math.round(s.volume * 100),
        shuffle: s.shuffle,
        repeat: s.repeat,
        autoplay: s.autoplay,
        playingFrom: s.source,
        upNext: s.queue.slice(s.index + 1, s.index + 11).map(brief),
      });
    }),
  );

  server.registerTool(
    "search",
    {
      title: "Search YouTube Music",
      description: "Search songs, albums, artists, playlists or videos. Returns ids to use with the other tools.",
      inputSchema: { query: z.string(), type: z.enum(["all", "songs", "albums", "artists", "playlists", "videos"]).optional(), limit: z.number().int().positive().max(50).optional() },
      annotations: ro,
    },
    wrap(async ({ query, type, limit }) => {
      const p = await music.search(query, type && type !== "all" ? type : undefined);
      const items = p.shelves.flatMap((s) => s.items);
      const seen = new Set<string>();
      return json(items.filter((i) => !seen.has(i.id) && seen.add(i.id)).slice(0, limit ?? 15).map(brief));
    }),
  );

  server.registerTool(
    "play_song",
    { title: "Play a song", description: "Play a song now (by videoId, or the top search hit for a query), followed by its radio.", inputSchema: { videoId: z.string().optional(), query: z.string().optional() } },
    wrap(async ({ videoId, query }) => {
      let t: Track | undefined;
      if (videoId) t = await songById(videoId);
      else if (query) t = (await music.search(query, "songs")).shelves.flatMap((s) => s.items).find(isTrackItem);
      if (!t) throw new Error("Nothing found to play.");
      await player.playRadio(t);
      return text(`Playing ${t.title} — ${t.artists.map((a) => a.name).join(", ")}`);
    }),
  );

  server.registerTool(
    "play_collection",
    { title: "Play album / playlist / artist", description: "Play an album, playlist or artist (mix) by browseId. shuffle is optional.", inputSchema: { browseId: z.string(), shuffle: z.boolean().optional() } },
    wrap(async ({ browseId, shuffle }) => {
      const page = browseId.startsWith("VL") || browseId.startsWith("PL") ? await music.fullPlaylist(browseId.startsWith("PL") ? "VL" + browseId : browseId, 500) : await music.browse(browseId);
      const h = page.header;
      if (page.tracks?.length) {
        await player.playList(page.tracks, 0, h?.title ?? "", { shuffle });
        return text(`Playing ${h?.title ?? browseId} (${page.tracks.length} songs)`);
      }
      const pid = shuffle ? h?.shufflePlaylistId ?? h?.radioPlaylistId : h?.radioPlaylistId ?? h?.shufflePlaylistId;
      if (!pid) throw new Error("Nothing playable there.");
      await player.playPlaylistId(pid, h?.title ?? "");
      return text(`Playing ${h?.title ?? browseId}`);
    }),
  );

  server.registerTool(
    "control",
    {
      title: "Playback control",
      description: "pause, resume, toggle, next, previous, seek (seconds), volume (0-100), shuffle on/off, repeat off/all/one, autoplay on/off.",
      inputSchema: {
        action: z.enum(["pause", "resume", "toggle", "next", "previous", "seek", "volume", "shuffle", "repeat", "autoplay"]),
        value: z.union([z.number(), z.string(), z.boolean()]).optional(),
      },
    },
    wrap(async ({ action, value }) => {
      const on = value === true || value === "on" || value === "true" || value === 1;
      switch (action) {
        case "pause":
          await player.pause();
          break;
        case "resume":
          await player.play();
          break;
        case "toggle":
          await player.toggle();
          break;
        case "next":
          await player.next();
          break;
        case "previous":
          await player.prev();
          break;
        case "seek":
          await player.seek(Number(value) || 0);
          break;
        case "volume":
          await player.setVolume((Number(value) || 0) / 100);
          break;
        case "shuffle":
          player.setShuffle(on);
          break;
        case "repeat":
          player.setRepeat(value === "one" ? "one" : value === "all" ? "all" : "off");
          break;
        case "autoplay":
          player.setAutoplay(on);
          break;
      }
      return text("ok");
    }),
  );

  server.registerTool(
    "queue_add",
    { title: "Add to queue", description: "Add songs (videoIds) to the queue: next = play right after the current song, otherwise at the end.", inputSchema: { videoIds: z.array(z.string()).min(1).max(100), next: z.boolean().optional() } },
    wrap(async ({ videoIds, next }) => {
      const tracks: Track[] = [];
      for (const id of videoIds) tracks.push(await songById(id));
      if (next) player.addNext(tracks);
      else player.addToQueue(tracks);
      return text(`Queued ${tracks.length} song(s).`);
    }),
  );

  server.registerTool(
    "get_queue",
    { title: "Get queue", description: "The whole queue with the current position.", annotations: ro },
    wrap(async () => json({ index: player.state.index, playingFrom: player.state.source, queue: player.state.queue.map((t, i) => ({ position: i, ...brief(t) })) })),
  );

  server.registerTool(
    "queue_jump",
    { title: "Jump in queue", description: "Play the song at a queue position (from get_queue).", inputSchema: { position: z.number().int().min(0) } },
    wrap(async ({ position }) => {
      await player.jump(position);
      return text("ok");
    }),
  );

  server.registerTool(
    "get_lyrics",
    { title: "Lyrics", description: "Lyrics of the current song (or of a videoId), with timestamps when synced lyrics exist.", inputSchema: { videoId: z.string().optional() }, annotations: ro },
    wrap(async ({ videoId }) => {
      const t = videoId ? await songById(videoId) : player.current;
      if (!t) throw new Error("Nothing is playing.");
      const l = await music.lyrics(t);
      if (l.synced) return text(l.synced.map((x) => `[${formatTime(x.t)}] ${x.text}`).join("\n"));
      return text(l.plain ?? "No lyrics found.");
    }),
  );

  server.registerTool(
    "like",
    { title: "Like a song", description: "Like or unlike a song (default: the current one). Liked songs are the user's favorites.", inputSchema: { videoId: z.string().optional(), like: z.boolean().optional() } },
    wrap(async ({ videoId, like }) => {
      const id = videoId ?? player.current?.id;
      if (!id) throw new Error("Nothing is playing.");
      await music.like(id, like ?? true);
      if (id === player.current?.id) player.state.liked = like ?? true;
      return text(like === false ? "Removed from liked songs." : "Added to liked songs.");
    }),
  );

  server.registerTool(
    "list_playlists",
    { title: "Library playlists", description: "The user's playlists in their YouTube Music library.", annotations: ro },
    wrap(async () => json((await music.libraryPlaylists(true)).map((p) => ({ id: p.id, title: p.title, subtitle: p.subtitle })))),
  );

  server.registerTool(
    "get_playlist",
    { title: "Get playlist / album", description: "Tracks of a playlist or album by browseId (VL… / MPREb_…). 'liked' gives the liked songs.", inputSchema: { browseId: z.string(), limit: z.number().int().positive().max(1000).optional() }, annotations: ro },
    wrap(async ({ browseId, limit }) => {
      const id = browseId === "liked" ? "VLLM" : browseId;
      const p = id.startsWith("MPRE") ? await music.browse(id) : await music.fullPlaylist(id, limit ?? 300);
      return json({ title: p.header?.title, subtitle: [p.header?.subtitle, p.header?.second].filter(Boolean).join(" · "), tracks: (p.tracks ?? []).slice(0, limit ?? 300).map(brief) });
    }),
  );

  server.registerTool(
    "create_playlist",
    { title: "Create playlist", description: "Create a private playlist in the user's library, optionally with songs.", inputSchema: { title: z.string().min(1), description: z.string().optional(), videoIds: z.array(z.string()).optional() } },
    wrap(async ({ title, description, videoIds }) => {
      const id = await music.createPlaylist(title, videoIds ?? [], description ?? "");
      return text(`Created playlist "${title}" (VL${id}).`);
    }),
  );

  server.registerTool(
    "add_to_playlist",
    { title: "Add to playlist", description: "Add songs to one of the user's playlists.", inputSchema: { playlistId: z.string(), videoIds: z.array(z.string()).min(1) } },
    wrap(async ({ playlistId, videoIds }) => {
      await music.addToPlaylist(playlistId, videoIds);
      return text(`Added ${videoIds.length} song(s).`);
    }),
  );

  return server;
}

export interface McpHandle {
  port: number;
  close: () => Promise<void>;
}

export async function startMcp(music: Music, player: Player, port: number, token: string): Promise<McpHandle> {
  const endpoint = `/mcp/${token}`;
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/health") return void res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true,"name":"ember-music"}');
    if (url.pathname !== endpoint) return void res.writeHead(404).end("Not found");
    if (req.method !== "POST") return void res.writeHead(405, { allow: "POST" }).end();
    try {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
      const server = createServer(music, player);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message: String(e) }, id: null }));
    }
  });
  await new Promise<void>((resolve, reject) => {
    srv.once("error", reject);
    srv.listen(port, "127.0.0.1", () => resolve());
  });
  return { port: (srv.address() as import("node:net").AddressInfo).port, close: () => new Promise((r) => srv.close(() => r())) };
}
