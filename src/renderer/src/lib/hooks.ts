import { useEffect, useRef, useState } from "react";
import type { Lyrics, Track } from "../../../core/types";
import { call, errText } from "../api";
import { timeStore, playerStore } from "../store";

/** Re-render on every animation frame while `active`. */
export function useFrame(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      set((n) => (n + 1) % 1e6);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

/** Smooth playback position: the last reported time plus what has elapsed since. */
export function livePosition(): number {
  const t = timeStore.get();
  if (!t.playing || t.buffering || t.ad) return t.position;
  return Math.min(t.duration || Infinity, t.position + (performance.now() - t.at) / 1000);
}

/** Current track (stable reference while it doesn't change). */
export function useCurrent(): Track | null {
  return playerStore.use((s) => s.queue[s.index] ?? null);
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string; loading: boolean; reload: () => void; setData: (d: T) => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    fn()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(errText(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { data, error, loading, reload: () => setN((x) => x + 1), setData };
}

const lyricsCache = new Map<string, Lyrics>();
export function useLyrics(track: Track | null): { lyrics: Lyrics | null; loading: boolean } {
  const [state, setState] = useState<{ id: string; lyrics: Lyrics | null; loading: boolean }>({ id: "", lyrics: null, loading: false });
  useEffect(() => {
    if (!track) return setState({ id: "", lyrics: null, loading: false });
    const hit = lyricsCache.get(track.id);
    if (hit) return setState({ id: track.id, lyrics: hit, loading: false });
    let alive = true;
    setState({ id: track.id, lyrics: null, loading: true });
    call<Lyrics>("lyrics", track)
      .then((l) => {
        lyricsCache.set(track.id, l);
        if (alive) setState({ id: track.id, lyrics: l, loading: false });
      })
      .catch(() => alive && setState({ id: track.id, lyrics: { synced: null, plain: null, source: "" }, loading: false }));
    return () => {
      alive = false;
    };
  }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return { lyrics: state.lyrics, loading: state.loading };
}

/** Audio spectrum (24 bands, 0-255) polled from the player while `active`. Smoothed bass in `.bass` (0-1). */
export function useLevels(active: boolean) {
  const ref = useRef<{ bands: number[]; bass: number }>({ bands: new Array(24).fill(0), bass: 0 });
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let busy = false;
    const id = setInterval(async () => {
      if (busy) return;
      busy = true;
      const l = await call<number[] | null>("levels").catch(() => null);
      busy = false;
      if (!alive) return;
      if (l && l.length) {
        const bass = (l[2] + l[3] + l[4] + l[5]) / 4 / 255;
        ref.current = { bands: l, bass: ref.current.bass * 0.55 + bass * 0.45 };
      } else ref.current = { bands: ref.current.bands.map((v) => v * 0.8), bass: ref.current.bass * 0.8 };
      set((n) => (n + 1) % 1e6);
    }, 40);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [active]);
  return ref.current;
}

/** Ctrl on Windows/Linux, ⌘ on macOS. */
export const modKey = () => (window.ember.platform === "darwin" ? "⌘" : "Ctrl");
