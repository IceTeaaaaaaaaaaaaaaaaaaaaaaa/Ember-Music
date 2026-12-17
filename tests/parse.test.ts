import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseBrowse, parseNext, parseSearch, parseLyricsBrowse, parseDuration, upscale } from "../src/core/parse";
import { parseLrc, pickBest } from "../src/core/lyrics";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), "utf8"));

describe("parser", () => {
  it("parses the home feed into shelves", () => {
    const p = parseBrowse(fx("home"), "FEmusic_home");
    expect(p.shelves.length).toBeGreaterThan(1);
    const songs = p.shelves.flatMap((s) => s.items).filter((i) => i.kind === "song" || i.kind === "video");
    expect(songs.length).toBeGreaterThan(5);
    expect(songs[0].id).toMatch(/^[\w-]{11}$/);
    expect(songs[0].thumb).toMatch(/^https:/);
    expect(songs[0].artists.length).toBeGreaterThan(0);
  });

  it("parses search with a top result", () => {
    const p = parseSearch(fx("search"));
    expect(p.shelves[0].title).toBe("Top result");
    expect(p.shelves[0].items[0].id).toBe("4D7u5KF7SP8");
    const all = p.shelves.flatMap((s) => s.items);
    expect(all.length).toBeGreaterThan(15);
    expect(all.some((i) => i.kind === "album")).toBe(true);
  });

  it("parses an album with tracks and header", () => {
    const p = parseBrowse(fx("album"), "MPREb_x");
    expect(p.header?.kind).toBe("album");
    expect(p.header?.title).toBe("Random Access Memories");
    expect(p.header?.artists[0].name).toBe("Daft Punk");
    expect(p.header?.playlistId).toMatch(/^OLAK/);
    expect(p.tracks?.length).toBe(13);
    expect(p.tracks?.[0].duration).toBe(276);
    expect(p.tracks?.[0].thumb).toBeTruthy();
  });

  it("parses a playlist", () => {
    const p = parseBrowse(fx("playlist"), "VLRDCLAK5uy_x");
    expect(p.header?.kind).toBe("playlist");
    expect(p.tracks!.length).toBeGreaterThan(20);
    expect(p.tracks![0].duration).toBeGreaterThan(60);
  });

  it("parses an artist page", () => {
    const p = parseBrowse(fx("artist"), "UC_x");
    expect(p.header?.kind).toBe("artist");
    expect(p.header?.title).toBe("Daft Punk");
    expect(p.header?.radioPlaylistId).toBeTruthy();
    expect(p.shelves.length).toBeGreaterThan(3);
    expect(p.shelves.some((s) => s.layout === "cards" && s.items.some((i) => i.kind === "album" || i.kind === "single"))).toBe(true);
  });

  it("parses the up-next radio", () => {
    const n = parseNext(fx("next"));
    expect(n.tracks.length).toBeGreaterThan(20);
    expect(n.tracks[0].id).toBe("4D7u5KF7SP8");
    expect(n.continuation).toBeTruthy();
    expect(n.lyricsId).toMatch(/^MPLY/);
    expect(n.tracks[0].artists.length).toBeGreaterThan(0);
  });

  it("parses plain lyrics", () => {
    const l = parseLyricsBrowse(fx("lyrics"));
    expect(l?.text).toContain("get lucky");
  });

  it("helpers", () => {
    expect(parseDuration("6:10")).toBe(370);
    expect(parseDuration("1:02:03")).toBe(3723);
    expect(parseDuration("Album")).toBeUndefined();
    expect(upscale("https://lh3.googleusercontent.com/abc=w60-h60-l90-rj", 300)).toBe("https://lh3.googleusercontent.com/abc=w300-h300-l90-rj");
  });
});

describe("lyrics", () => {
  it("parses LRC", () => {
    const l = parseLrc("[00:01.50] Hello\n[00:03.00]World\n[01:02.25][01:10.00] Again\n[ar: x]");
    expect(l).toEqual([
      { t: 1.5, text: "Hello" },
      { t: 3, text: "World" },
      { t: 62.25, text: "Again" },
      { t: 70, text: "Again" },
    ]);
  });
  it("picks the closest duration with synced lyrics", () => {
    const best = pickBest(
      [
        { duration: 200, syncedLyrics: null, plainLyrics: "a" },
        { duration: 371, syncedLyrics: "[00:01.00]x", plainLyrics: "x" },
        { duration: 500, syncedLyrics: "[00:01.00]y", plainLyrics: "y" },
      ],
      370,
    );
    expect(best?.syncedLyrics).toBe("[00:01.00]x");
  });
});
