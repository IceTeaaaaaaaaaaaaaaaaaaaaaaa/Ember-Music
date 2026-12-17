// Time-synced lyrics from LRCLIB (free, open lyrics database), with YT Music's own plain lyrics as a fallback.
import type { LyricLine, Lyrics, Track } from "./types.js";

const UA = "Ember Music (desktop music player)";
const API = "https://lrclib.net/api";

export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!tags.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const m of tags) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text });
  }
  return out.sort((a, b) => a.t - b.t);
}

interface LrcRecord {
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  instrumental?: boolean;
  trackName?: string;
  artistName?: string;
}

/** The record whose length is closest to the track's, preferring ones with synced lyrics. */
export function pickBest(records: LrcRecord[], duration?: number): LrcRecord | undefined {
  const score = (r: LrcRecord) => (r.syncedLyrics ? 0 : 1000) + (duration && r.duration ? Math.abs(r.duration - duration) : 50);
  const ok = records.filter((r) => r.syncedLyrics || r.plainLyrics);
  ok.sort((a, b) => score(a) - score(b));
  const best = ok[0];
  if (best && duration && best.duration && Math.abs(best.duration - duration) > 12) return best.syncedLyrics ? { ...best, syncedLyrics: null } : best;
  return best;
}

/** "Get Lucky (feat. Pharrell Williams) - Remastered 2013" → "Get Lucky". */
export function cleanTitle(t: string): string {
  return t
    .replace(/\s*[([](feat|ft|with|prod|official|lyric|audio|video|visuali[sz]er|remaster|live|explicit|clean|hd|4k)[^)\]]*[)\]]/gi, "")
    .replace(/\s+-\s+(remaster|live|radio edit|single version|mono|stereo).*$/i, "")
    .trim();
}

async function getJson(url: string, timeoutMs = 7000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, signal: ctrl.signal });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`lyrics ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSyncedLyrics(track: Track): Promise<LrcRecord | undefined> {
  const title = cleanTitle(track.title);
  const artist = track.artists[0]?.name ?? "";
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  if (track.album?.name) q.set("album_name", track.album.name);
  if (track.duration) q.set("duration", String(Math.round(track.duration)));
  try {
    const exact = (await getJson(`${API}/get?${q}`)) as LrcRecord | null;
    if (exact && (exact.syncedLyrics || exact.plainLyrics)) {
      if (exact.syncedLyrics) return exact;
    }
    const list = (await getJson(`${API}/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`)) as LrcRecord[] | null;
    const best = pickBest(list ?? [], track.duration);
    if (best?.syncedLyrics) return best;
    if (!best) {
      const loose = (await getJson(`${API}/search?${new URLSearchParams({ q: `${artist} ${title}` })}`)) as LrcRecord[] | null;
      return pickBest(loose ?? [], track.duration) ?? exact ?? undefined;
    }
    return best ?? exact ?? undefined;
  } catch {
    return undefined;
  }
}

export function toLyrics(rec: LrcRecord | undefined, ytPlain: { text: string; source: string } | null): Lyrics {
  const synced = rec?.syncedLyrics ? parseLrc(rec.syncedLyrics) : null;
  if (synced && synced.length > 2) return { synced, plain: rec?.plainLyrics ?? ytPlain?.text ?? null, source: "LRCLIB" };
  if (ytPlain) return { synced: null, plain: ytPlain.text, source: ytPlain.source || "YouTube Music" };
  if (rec?.plainLyrics) return { synced: null, plain: rec.plainLyrics, source: "LRCLIB" };
  return { synced: null, plain: null, source: "" };
}
