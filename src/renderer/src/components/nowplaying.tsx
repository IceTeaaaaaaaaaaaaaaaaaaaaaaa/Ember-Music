// Now Playing: the album sleeve with its record sliding out and spinning, synced lyrics, and karaoke.
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Ellipsis, ListMusic, Maximize, Mic2, MicVocal, Minimize, X, AudioLines } from "lucide-react";
import type { LyricLine, Lyrics, Track } from "../../../core/types";
import { call } from "../api";
import { appStore, openMenu, playerStore, timeStore } from "../store";
import { livePosition, useCurrent, useFrame, useLevels, useLyrics } from "../lib/hooks";
import { itemMenu } from "../actions";
import { Art, Glide, Spinner, Switch, Vinyl, spring } from "./bits";
import { Links } from "./items";
import { LikeButton, Progress, QueueList, Transport, VolumeControl } from "./player";

/** Index of the line being sung at `pos` (lyrics run a hair early so the eye leads the ear). */
function activeLine(lines: LyricLine[], pos: number): number {
  let lo = 0,
    hi = lines.length - 1,
    ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= pos + 0.18) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** How far (0-1) through line `i` the singer is, for word-by-word fill. */
function lineProgress(lines: LyricLine[], i: number, pos: number): number {
  const l = lines[i];
  if (!l) return 0;
  const next = lines[i + 1]?.t ?? l.t + 6;
  // Lines are usually sung faster than the gap to the next one; cap by text length.
  const span = Math.max(0.8, Math.min(next - l.t - 0.15, 1.2 + l.text.length * 0.075));
  return Math.max(0, Math.min(1, (pos - l.t + 0.18) / span));
}

function FillLine({ text, p }: { text: string; p: number }) {
  const words = text.split(/(\s+)/);
  const total = text.replace(/\s+/g, "").length || 1;
  let acc = 0;
  return (
    <>
      {words.map((w, i) => {
        if (/^\s+$/.test(w)) return w;
        const start = acc / total;
        acc += w.length;
        const end = acc / total;
        const wp = Math.max(0, Math.min(1, (p - start) / Math.max(0.0001, end - start)));
        return (
          <span key={i} className="kw" style={{ ["--p" as string]: `${(wp * 100).toFixed(1)}%` }}>
            {w}
          </span>
        );
      })}
    </>
  );
}

/** Synced (or plain) lyrics that follow the song; click a line to jump there. */
export function LyricsView({ track, variant }: { track: Track | null; variant: "panel" | "stage" }) {
  const { lyrics, loading } = useLyrics(track);
  const playing = timeStore.use((s) => s.playing);
  const synced = lyrics?.synced ?? null;
  useFrame(!!synced && playing);
  const pos = livePosition();
  const cur = synced ? activeLine(synced, pos) : -1;
  const box = useRef<HTMLDivElement>(null);
  const userScroll = useRef(0);
  useEffect(() => {
    const el = box.current;
    if (!el || cur < 0 || Date.now() - userScroll.current < 3500) return;
    const line = el.querySelector<HTMLElement>(`[data-i="${cur}"]`);
    if (!line) return;
    const target = line.offsetTop - el.clientHeight * (variant === "stage" ? 0.36 : 0.32);
    el.scrollTo({ top: target, behavior: "smooth" });
  }, [cur, variant]);
  useEffect(() => box.current?.scrollTo({ top: 0 }), [track?.id]);
  if (!track) return <div className={`lyrics ${variant} empty-l`}>Play a song to see its lyrics.</div>;
  if (loading) return <div className={`lyrics ${variant} empty-l`}><Spinner /></div>;
  if (!lyrics?.synced && !lyrics?.plain)
    return (
      <div className={`lyrics ${variant} empty-l`}>
        <MicVocal size={26} strokeWidth={1.5} />
        <p>No lyrics found for this song.</p>
      </div>
    );
  const onWheel = () => (userScroll.current = Date.now());
  if (!synced)
    return (
      <div className={`lyrics ${variant} plain`} ref={box} onWheel={onWheel}>
        <pre>{lyrics!.plain}</pre>
        <p className="lyrics-src">Not time-synced{lyrics!.source ? ` · ${lyrics!.source}` : ""}</p>
      </div>
    );
  return (
    <div className={`lyrics ${variant} synced`} ref={box} onWheel={onWheel}>
      <div className="lyrics-pad" />
      {synced.map((l, i) => {
        const state = i === cur ? "now" : i < cur ? "past" : "future";
        const dist = Math.abs(i - cur);
        return (
          <p
            key={i}
            data-i={i}
            className={`ll ${state} ${!l.text ? "gap" : ""}`}
            style={{ ["--d" as string]: Math.min(dist, 6) }}
            onClick={() => {
              userScroll.current = 0;
              timeStore.set({ position: l.t, at: performance.now() });
              void call("seek", l.t);
            }}
          >
            {l.text ? i === cur && variant === "stage" ? <FillLine text={l.text} p={lineProgress(synced, i, pos)} /> : l.text : "♪"}
          </p>
        );
      })}
      <p className="lyrics-src">Lyrics from {lyrics!.source}</p>
      <div className="lyrics-pad" />
    </div>
  );
}

/** Big centered lines with word fill, the previous line above and the next ones below. */
function KaraokeLyrics({ lyrics, loading, scale }: { lyrics: Lyrics | null; loading: boolean; scale: number }) {
  const playing = timeStore.use((s) => s.playing);
  const synced = lyrics?.synced ?? null;
  useFrame(!!synced && playing);
  const pos = livePosition();
  if (loading) return <div className="k-lyrics"><Spinner size={26} /></div>;
  if (!synced)
    return (
      <div className="k-lyrics">
        <p className="k-none">{lyrics?.plain ? "This song only has unsynced lyrics, so karaoke can't follow along." : "No lyrics found for this song."}</p>
      </div>
    );
  let cur = activeLine(synced, pos);
  // Skip blank lines in karaoke: show the next sung one with a countdown.
  const nextSung = (from: number) => {
    for (let i = from; i < synced.length; i++) if (synced[i].text) return i;
    return -1;
  };
  const showing = cur >= 0 && synced[cur].text ? cur : -1;
  const upcoming = nextSung(cur + 1);
  const wait = upcoming >= 0 ? synced[upcoming].t - pos : 0;
  const countdown = showing < 0 && upcoming >= 0 && wait < 3.2 && wait > 0;
  if (showing < 0) cur = upcoming;
  const prevIdx = (() => {
    for (let i = (showing >= 0 ? showing : upcoming) - 1; i >= 0; i--) if (synced[i].text) return i;
    return -1;
  })();
  const after: number[] = [];
  for (let i = (showing >= 0 ? showing : upcoming) + 1; i < synced.length && after.length < 2; i++) if (synced[i].text) after.push(i);
  return (
    <div className="k-lyrics" style={{ ["--ks" as string]: scale }}>
      <AnimatePresence mode="popLayout" initial={false}>
        {prevIdx >= 0 && (
          <motion.p key={"p" + prevIdx} className="k-line past" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -30 }} transition={spring}>
            {synced[prevIdx].text}
          </motion.p>
        )}
        {cur >= 0 && (
          <motion.p key={"c" + cur} className={`k-line now ${showing < 0 ? "waiting" : ""}`} layout initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -30 }} transition={spring}>
            {countdown && (
              <span className="k-count" aria-hidden>
                {[3, 2, 1].map((n) => (
                  <i key={n} className={wait < n ? "lit" : ""} />
                ))}
              </span>
            )}
            <FillLine text={synced[cur].text} p={showing >= 0 ? lineProgress(synced, cur, pos) : 0} />
          </motion.p>
        )}
        {after.map((i) => (
          <motion.p key={"n" + i} className="k-line next" layout initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
            {synced[i].text}
          </motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}

function Spectrum({ bands }: { bands: number[] }) {
  return (
    <div className="spectrum" aria-hidden>
      {bands.map((b, i) => (
        <i key={i} style={{ transform: `scaleY(${Math.max(0.04, b / 255).toFixed(3)})` }} />
      ))}
    </div>
  );
}

/** Sleeve with the record peeking out; the record slides further out and spins while playing. */
function Deck({ track, playing, beat }: { track: Track; playing: boolean; beat: number }) {
  const [size, setSize] = useState(340);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize(Math.max(180, Math.min(r.width / 1.55, r.height, 460)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="deck-wrap" ref={ref}>
      <div className={`deck ${playing ? "playing" : ""}`} style={{ width: size * 1.5, height: size, ["--s" as string]: `${size}px` }}>
        <div className="deck-record">
          <Vinyl src={track.thumb} spinning={playing} size={size * 0.94} beat={beat} />
        </div>
        <div className="deck-sleeve">
          <Art src={track.thumb} />
          <div className="sleeve-edge" />
        </div>
      </div>
    </div>
  );
}

export function NowPlaying() {
  const open = appStore.use((s) => s.nowPlaying);
  const karaoke = appStore.use((s) => s.karaoke);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className={`np ${karaoke ? "karaoke" : ""}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={{ type: "spring", stiffness: 300, damping: 32 }}>
          {karaoke ? <KaraokeView /> : <StageView />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function NpGlow({ beat }: { beat: number }) {
  return <div className="np-glow" style={{ ["--beat" as string]: beat.toFixed(3) }} aria-hidden />;
}

function StageView() {
  const t = useCurrent();
  const playing = playerStore.use((s) => s.playing);
  const [side, setSide] = useState<"lyrics" | "queue">("lyrics");
  const levels = useLevels(playing);
  if (!t)
    return (
      <div className="np-empty">
        <p>Nothing is playing.</p>
        <button className="btn ghost" onClick={() => appStore.set({ nowPlaying: false })}>
          Back to browsing
        </button>
      </div>
    );
  return (
    <>
      <NpGlow beat={levels.bass} />
      <header className="np-head">
        <button className="icon-btn" onClick={() => appStore.set({ nowPlaying: false })} aria-label="Close now playing" title="Close (Esc)">
          <ChevronDown size={20} />
        </button>
        <div className="np-source">{playerStore.get().source && <>Playing from <strong>{playerStore.get().source}</strong></>}</div>
        <div className="np-tabs">
          <button className={`pill-tab ${side === "lyrics" ? "on" : ""}`} onClick={() => setSide("lyrics")}>
            {side === "lyrics" && <Glide id="np-tab" />}
            <MicVocal size={15} /> Lyrics
          </button>
          <button className={`pill-tab ${side === "queue" ? "on" : ""}`} onClick={() => setSide("queue")}>
            {side === "queue" && <Glide id="np-tab" />}
            <ListMusic size={15} /> Up next
          </button>
          <button className="pill-tab accent" onClick={() => appStore.set({ karaoke: true })} title="Karaoke">
            <Mic2 size={15} /> Karaoke
          </button>
        </div>
      </header>
      <div className="np-body">
        <section className="np-stage">
          <Deck track={t} playing={playing} beat={levels.bass} />
          <div className="np-meta">
            <div className="np-title-row">
              <div>
                <h2 className="np-title">{t.title}</h2>
                <p className="np-artist">
                  <Links refs={t.artists} fallback={t.subtitle} />
                  {t.album?.name && (
                    <span className="muted">
                      {" · "}
                      {t.album.name}
                    </span>
                  )}
                </p>
              </div>
              <div className="np-title-actions">
                <LikeButton size={20} />
                <button
                  className="icon-btn"
                  aria-label="More"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    openMenu({ clientX: r.left - 200, clientY: r.bottom + 6 }, itemMenu(t));
                  }}
                >
                  <Ellipsis size={19} />
                </button>
              </div>
            </div>
            <Progress big />
            <div className="np-controls">
              <Transport big />
            </div>
            <div className="np-volume">
              <VolumeControl />
            </div>
          </div>
        </section>
        <section className="np-side">{side === "lyrics" ? <LyricsView track={t} variant="stage" /> : <QueueList />}</section>
      </div>
    </>
  );
}

function KaraokeView() {
  const t = useCurrent();
  const playing = playerStore.use((s) => s.playing);
  const vocal = playerStore.use((s) => s.vocalReducer);
  const full = appStore.use((s) => s.fullscreen);
  const scale = appStore.use((s) => s.config?.karaoke.fontScale ?? 1);
  const { lyrics, loading } = useLyrics(t);
  const levels = useLevels(playing);
  const bands = useMemo(() => levels.bands.slice(0, 24), [levels.bands]);
  const exit = () => {
    if (full) void call("fullscreen", false);
    appStore.set({ karaoke: false });
  };
  if (!t) return null;
  return (
    <>
      <NpGlow beat={levels.bass} />
      <header className="np-head">
        <button className="icon-btn" onClick={exit} aria-label="Leave karaoke" title="Leave karaoke (Esc)">
          <X size={19} />
        </button>
        <div className="k-now">
          <Art src={t.thumb} size={34} />
          <div>
            <strong>{t.title}</strong>
            <span>{t.artists.map((a) => a.name).join(", ")}</span>
          </div>
        </div>
        <div className="np-tabs">
          <label className="k-toggle" title="Cancels the vocals mixed in the center of the stereo image. Works best on studio recordings.">
            <AudioLines size={15} />
            <span>Vocal reducer</span>
            <Switch on={vocal} onChange={(v) => void call("vocal", v)} label="Vocal reducer" />
          </label>
          <button className={`pill-tab ${full ? "on" : ""}`} onClick={() => void call("fullscreen")} title={full ? "Exit full screen" : "Full screen"}>
            {full ? <Minimize size={15} /> : <Maximize size={15} />} {full ? "Exit full screen" : "Full screen"}
          </button>
        </div>
      </header>
      <KaraokeLyrics lyrics={lyrics} loading={loading} scale={scale} />
      <footer className="k-foot">
        <div className="k-disc">
          <Vinyl src={t.thumb} spinning={playing} size={64} beat={levels.bass} />
        </div>
        <div className="k-progress">
          <Progress />
        </div>
        <Transport />
      </footer>
      <Spectrum bands={bands} />
    </>
  );
}
