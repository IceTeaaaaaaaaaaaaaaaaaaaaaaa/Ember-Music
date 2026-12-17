// Listening history math, shared by the desktop and Android apps.
import type { Track } from "./types.js";

export interface Play {
  id: string;
  title: string;
  artists: { name: string; id?: string }[];
  thumb: string;
  /** When the play started (epoch ms). */
  at: number;
  /** Seconds actually listened. */
  secs: number;
  /** Identifies one load of the song, so a replay counts as a new play. */
  session: number;
}

export interface StatsSummary {
  days: number;
  minutes: number;
  plays: number;
  topSongs: { id: string; title: string; artists: { name: string; id?: string }[]; thumb: string; plays: number; minutes: number }[];
  topArtists: { name: string; id?: string; thumb: string; plays: number; minutes: number }[];
  /** Minutes listened per day, oldest first (last 14 days). */
  daily: { day: string; minutes: number }[];
  /** Minutes listened per hour of the day (0–23). */
  hours: number[];
}

/** A play counts toward "plays" after 30 seconds of listening. */
export const COUNTS_AFTER = 30;
export const KEEP = 20000;


/** Append listening to the history; consecutive ticks of one load of a song merge into one play. */
export function addPlay(plays: Play[], t: Track, secs: number, session: number, now = Date.now()) {
  if (!t?.id || !(secs > 0)) return;
  const last = plays[plays.length - 1];
  if (last && last.id === t.id && last.session === session) last.secs += secs;
  else {
    plays.push({ id: t.id, title: t.title, artists: (t.artists ?? []).map((a) => ({ name: a.name, id: a.id })), thumb: t.thumb, at: now, secs, session });
    if (plays.length > KEEP) plays.splice(0, plays.length - KEEP);
  }
}

export function summarize(all: Play[], days: number, now: number): StatsSummary {
  const since = days > 0 ? now - days * 86400000 : 0;
  const plays = all.filter((p) => p.at >= since);
  const songs = new Map<string, StatsSummary["topSongs"][number]>();
  const artists = new Map<string, StatsSummary["topArtists"][number]>();
  const hours = new Array<number>(24).fill(0);
  let secs = 0;
  let counted = 0;
  for (const p of plays) {
    secs += p.secs;
    const n = p.secs >= COUNTS_AFTER ? 1 : 0;
    counted += n;
    hours[new Date(p.at).getHours()] += p.secs / 60;
    const s = songs.get(p.id) ?? { id: p.id, title: p.title, artists: p.artists, thumb: p.thumb, plays: 0, minutes: 0 };
    s.plays += n;
    s.minutes += p.secs / 60;
    songs.set(p.id, s);
    for (const a of p.artists.slice(0, 2)) {
      const key = a.id || a.name.toLowerCase();
      const x = artists.get(key) ?? { name: a.name, id: a.id, thumb: p.thumb, plays: 0, minutes: 0 };
      x.plays += n;
      x.minutes += p.secs / 60;
      artists.set(key, x);
    }
  }
  const daily: StatsSummary["daily"] = [];
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  for (let i = 13; i >= 0; i--) {
    const start = today.getTime() - i * 86400000;
    const end = start + 86400000;
    const m = all.filter((p) => p.at >= start && p.at < end).reduce((a, p) => a + p.secs, 0) / 60;
    daily.push({ day: new Date(start).toISOString().slice(0, 10), minutes: Math.round(m) });
  }
  const rank = <T extends { plays: number; minutes: number }>(xs: Iterable<T>) => [...xs].filter((x) => x.minutes >= 0.5).sort((a, b) => b.plays - a.plays || b.minutes - a.minutes);
  return {
    days,
    minutes: Math.round(secs / 60),
    plays: counted,
    topSongs: rank(songs.values()).slice(0, 10).map((s) => ({ ...s, minutes: Math.round(s.minutes) })),
    topArtists: rank(artists.values()).slice(0, 10).map((a) => ({ ...a, minutes: Math.round(a.minutes) })),
    daily,
    hours: hours.map((h) => Math.round(h)),
  };
}
