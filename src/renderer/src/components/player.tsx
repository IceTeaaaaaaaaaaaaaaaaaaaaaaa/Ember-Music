// The transport: player bar, progress, volume, the Up next panel and the mini player.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Moon, ListPlus, Heart, ListMusic, Maximize2, MicVocal, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume, Volume1, Volume2, VolumeX, X, GripVertical, Infinity as InfinityIcon, Expand, PictureInPicture2 } from "lucide-react";
import { formatTime } from "../../../core/parse";
import { call } from "../api";
import { appStore, openMenu, playerStore, timeStore } from "../store";
import { livePosition, useCurrent, useFrame } from "../lib/hooks";
import { itemMenu, setLiked, needSignIn } from "../actions";
import { Art, Bars, Spinner, Switch, Vinyl } from "./bits";
import { Links } from "./items";
import { saveQueueAsPlaylist, sleepLabel, sleepMenu } from "../lib/features";

export function Progress({ big }: { big?: boolean }) {
  const playing = timeStore.use((s) => s.playing);
  const duration = timeStore.use((s) => s.duration);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useFrame(playing && drag === null);
  const pos = drag ?? livePosition();
  const pct = duration ? Math.min(100, (pos / duration) * 100) : 0;
  const at = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (x - r.left) / r.width)) * duration;
  };
  const down = (e: React.PointerEvent) => {
    if (!duration) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag(at(e.clientX));
  };
  return (
    <div className={`progress ${big ? "big" : ""}`}>
      <span className="time">{formatTime(pos)}</span>
      <div
        className={`bar ${drag !== null ? "dragging" : ""}`}
        ref={bar}
        onPointerDown={down}
        onPointerMove={(e) => {
          if (!duration) return;
          if (drag !== null) setDrag(at(e.clientX));
          setHover(at(e.clientX));
        }}
        onPointerLeave={() => setHover(null)}
        onPointerUp={() => {
          if (drag !== null) {
            const t = drag;
            timeStore.set({ position: t, at: performance.now() });
            void call("seek", t);
          }
          setDrag(null);
        }}
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(pos)}
      >
        <div className="bar-track">
          <div className="bar-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="bar-knob" style={{ left: `${pct}%` }} />
        {hover !== null && drag === null && (
          <div className="bar-tip" style={{ left: `${(hover / (duration || 1)) * 100}%` }}>
            {formatTime(hover)}
          </div>
        )}
      </div>
      <span className="time">{formatTime(duration)}</span>
    </div>
  );
}

export function Transport({ big }: { big?: boolean }) {
  const playing = playerStore.use((s) => s.playing);
  const buffering = timeStore.use((s) => s.buffering);
  const shuffle = playerStore.use((s) => s.shuffle);
  const repeat = playerStore.use((s) => s.repeat);
  const has = playerStore.use((s) => s.index >= 0);
  const sz = big ? 22 : 18;
  return (
    <div className={`transport ${big ? "big" : ""}`}>
      <button className={`icon-btn ${shuffle ? "on" : ""}`} onClick={() => void call("shuffle", !shuffle)} aria-label="Shuffle" title={shuffle ? "Shuffle on" : "Shuffle"}>
        <Shuffle size={big ? 19 : 16} />
      </button>
      <button className="icon-btn" disabled={!has} onClick={() => void call("prev")} aria-label="Previous" title="Previous">
        <SkipBack size={sz} fill="currentColor" />
      </button>
      <button className="play-btn" disabled={!has} onClick={() => void call("toggle")} aria-label={playing ? "Pause" : "Play"}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={buffering && playing ? "wait" : playing ? "pause" : "play"}
            className="play-ic"
            initial={{ scale: 0.4, opacity: 0, rotate: -40 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 0.4, opacity: 0, rotate: 40 }}
            transition={{ type: "spring", stiffness: 600, damping: 32 }}
          >
            {buffering && playing ? <Spinner size={big ? 22 : 16} /> : playing ? <Pause size={big ? 24 : 18} fill="currentColor" /> : <Play size={big ? 24 : 18} fill="currentColor" className="nudge" />}
          </motion.span>
        </AnimatePresence>
      </button>
      <button className="icon-btn" disabled={!has} onClick={() => void call("next")} aria-label="Next" title="Next">
        <SkipForward size={sz} fill="currentColor" />
      </button>
      <button className={`icon-btn ${repeat !== "off" ? "on" : ""}`} onClick={() => void call("repeat")} aria-label={`Repeat ${repeat}`} title={repeat === "one" ? "Repeat one" : repeat === "all" ? "Repeat all" : "Repeat"}>
        {repeat === "one" ? <Repeat1 size={big ? 19 : 16} /> : <Repeat size={big ? 19 : 16} />}
      </button>
    </div>
  );
}

export function VolumeControl() {
  const volume = playerStore.use((s) => s.volume);
  const muted = playerStore.use((s) => s.muted);
  const [local, setLocal] = useState<number | null>(null);
  const v = local ?? (muted ? 0 : volume);
  const Icon = v === 0 ? VolumeX : v < 0.34 ? Volume : v < 0.67 ? Volume1 : Volume2;
  return (
    <div className="volume" onWheel={(e) => void call("volume", Math.max(0, Math.min(1, volume - Math.sign(e.deltaY) * 0.05)))}>
      <button className="icon-btn" onClick={() => void call("mute", !muted)} aria-label={muted ? "Unmute" : "Mute"}>
        <Icon size={17} />
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={v}
        style={{ ["--v" as string]: `${v * 100}%` }}
        aria-label="Volume"
        onChange={(e) => {
          const nv = Number(e.target.value);
          setLocal(nv);
          void call("volume", nv);
        }}
        onPointerUp={() => setLocal(null)}
        onKeyUp={() => setLocal(null)}
      />
    </div>
  );
}

export function LikeButton({ size = 17 }: { size?: number }) {
  const t = useCurrent();
  const liked = playerStore.use((s) => s.liked);
  const inSet = appStore.use((s) => (t ? s.liked.has(t.id) : false));
  const [pop, setPop] = useState(0);
  const on = liked || inSet;
  if (!t) return null;
  return (
    <button
      className={`icon-btn like ${on ? "on" : ""}`}
      onClick={() => {
        if (needSignIn()) return;
        if (!on) setPop((n) => n + 1);
        void setLiked(t.id, !on);
      }}
      aria-label={on ? "Unlike" : "Like"}
      title={on ? "Liked" : "Like"}
    >
      <motion.span key={pop} className="like-ic" initial={false} animate={pop ? { scale: [0.5, 1.35, 0.92, 1] } : { scale: 1 }} transition={{ duration: 0.45, ease: "easeOut" }}>
        <Heart size={size} fill={on ? "currentColor" : "none"} />
      </motion.span>
      {pop > 0 && on && <span className="like-burst" key={pop} aria-hidden />}
    </button>
  );
}

export function PlayerBar() {
  const t = useCurrent();
  const playing = playerStore.use((s) => s.playing);
  const ad = timeStore.use((s) => s.ad);
  const panel = appStore.use((s) => s.panel);
  const error = playerStore.use((s) => s.error);
  return (
    <footer className="player-bar panel liquid">
      <div className="pb-left">
        {t ? (
          <>
            <button className="pb-art" onClick={() => appStore.set({ nowPlaying: true, karaoke: false })} aria-label="Open now playing" title="Now playing">
              <Vinyl src={t.thumb} spinning={playing} size={54} />
              <span className="pb-art-cover">
                <Art src={t.thumb} size={46} />
              </span>
              <span className="pb-expand">
                <Expand size={14} />
              </span>
            </button>
            <motion.div className="pb-meta" key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} onContextMenu={(e) => openMenu(e, itemMenu(t))}>
              <div className="pb-title" title={t.title}>
                {ad ? "Advertisement" : t.title}
              </div>
              <div className="pb-artist">{error ? <span className="err">{error}</span> : <Links refs={t.artists} fallback={t.subtitle} />}</div>
            </motion.div>
            <LikeButton />
          </>
        ) : (
          <div className="pb-empty">Pick something to play</div>
        )}
      </div>
      <div className="pb-center">
        <Transport />
        <Progress />
      </div>
      <div className="pb-right">
        <SleepButton />
        <button className={`icon-btn ${panel === "lyrics" ? "on" : ""}`} onClick={() => appStore.set({ panel: panel === "lyrics" ? null : "lyrics" })} aria-label="Lyrics" title="Lyrics">
          <MicVocal size={17} />
        </button>
        <button className={`icon-btn ${panel === "queue" ? "on" : ""}`} onClick={() => appStore.set({ panel: panel === "queue" ? null : "queue" })} aria-label="Up next" title="Up next">
          <ListMusic size={17} />
        </button>
        <VolumeControl />
        <button className="icon-btn" onClick={() => appStore.set({ nowPlaying: true, karaoke: false })} aria-label="Now playing" title="Now playing">
          <Maximize2 size={16} />
        </button>
      </div>
    </footer>
  );
}

function SleepButton() {
  const sleepAt = playerStore.use((s) => s.sleepAt);
  const sleepEnd = playerStore.use((s) => s.sleepEnd);
  const [, tick] = useState(0);
  const on = !!sleepAt || sleepEnd;
  useEffect(() => {
    if (!sleepAt) return;
    const id = setInterval(() => tick((n) => n + 1), 15000);
    return () => clearInterval(id);
  }, [sleepAt]);
  return (
    <button
      className={`icon-btn sleep-btn ${on ? "on" : ""}`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        openMenu({ clientX: r.left, clientY: r.top - 8 }, sleepMenu());
      }}
      aria-label="Sleep timer"
      title={on ? `Sleep timer: ${sleepLabel(sleepAt, sleepEnd)}` : "Sleep timer"}
    >
      <Moon size={16} />
      {on && <span className="sleep-left">{sleepEnd ? "end" : sleepLabel(sleepAt, false).replace(" min", "m")}</span>}
    </button>
  );
}

export function QueueList({ dense }: { dense?: boolean }) {
  const queue = playerStore.use((s) => s.queue);
  const index = playerStore.use((s) => s.index);
  const source = playerStore.use((s) => s.source);
  const playing = playerStore.use((s) => s.playing);
  const autoplay = playerStore.use((s) => s.autoplay);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const cur = queue[index];
  const upcoming = queue.slice(index + 1, index + 201);
  return (
    <div className={`queue ${dense ? "dense" : ""}`}>
      {cur && (
        <>
          <div className="q-label">Now playing</div>
          <div className="q-row current">
            <Art src={cur.thumb} size={40} />
            <div className="tr-main">
              <div className="tr-title">{cur.title}</div>
              <div className="tr-sub">
                <Links refs={cur.artists} fallback={cur.subtitle} />
              </div>
            </div>
            <Bars paused={!playing} />
          </div>
        </>
      )}
      <div className="q-label with-action">
        <span>{source ? `Next from ${source}` : "Up next"}</span>
        {upcoming.length > 0 && (
          <span className="q-actions">
            <button className="icon-btn xs" onClick={() => saveQueueAsPlaylist()} aria-label="Save queue as a playlist" title="Save queue as a playlist">
              <ListPlus size={14} />
            </button>
            <button className="btn ghost xs" onClick={() => void call("clearUpcoming")}>
              Clear
            </button>
          </span>
        )}
      </div>
      {upcoming.length === 0 && <p className="q-empty">Nothing queued. {autoplay ? "Similar songs will follow." : "Turn on autoplay to keep the music going."}</p>}
      {upcoming.map((t, k) => {
        const i = index + 1 + k;
        return (
          <div
            key={t.id + i}
            className={`q-row ${over === i ? "drop" : ""} ${dragFrom === i ? "dragging" : ""}`}
            draggable
            onDragStart={(e) => {
              setDragFrom(i);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(i);
            }}
            onDragEnd={() => {
              setDragFrom(null);
              setOver(null);
            }}
            onDrop={() => {
              if (dragFrom !== null && dragFrom !== i) void call("move", dragFrom, i);
              setDragFrom(null);
              setOver(null);
            }}
            onDoubleClick={() => void call("jump", i)}
            onContextMenu={(e) => openMenu(e, [{ label: "Play now", onClick: () => void call("jump", i) }, { label: "Remove from queue", onClick: () => void call("removeAt", i) }, { separator: true }, ...itemMenu(t)])}
          >
            <GripVertical size={14} className="q-grip" />
            <Art src={t.thumb} size={38} />
            <div className="tr-main" onClick={() => void call("jump", i)}>
              <div className="tr-title">{t.title}</div>
              <div className="tr-sub">{t.artists.map((a) => a.name).join(", ") || t.subtitle}</div>
            </div>
            <span className="q-dur">{t.duration ? formatTime(t.duration) : ""}</span>
            <button className="icon-btn xs q-remove" onClick={() => void call("removeAt", i)} aria-label="Remove">
              <X size={14} />
            </button>
          </div>
        );
      })}
      <label className="q-autoplay">
        <InfinityIcon size={16} />
        <span>
          <strong>Autoplay</strong>
          <small>Keep playing similar songs</small>
        </span>
        <Switch on={autoplay} onChange={(v) => void call("autoplay", v)} label="Autoplay" />
      </label>
    </div>
  );
}

export function MiniPlayer() {
  const t = useCurrent();
  const playing = playerStore.use((s) => s.playing);
  return (
    <div className="mini">
      <div className="mini-card">
        <div className="mini-art">
          <Vinyl src={t?.thumb} spinning={playing} size={92} />
        </div>
        <div className="mini-main">
          <div className="mini-top">
            <div className="mini-meta">
              <div className="mini-title">{t?.title ?? "Nothing playing"}</div>
              <div className="mini-artist">{t ? t.artists.map((a) => a.name).join(", ") || t.subtitle : "Ember Music"}</div>
            </div>
            <div className="mini-win">
              <button className="icon-btn xs" onClick={() => void call("mini", false)} aria-label="Back to full window" title="Back to full window">
                <PictureInPicture2 size={14} />
              </button>
              <button className="icon-btn xs" onClick={() => void call("closeWindow")} aria-label="Close mini player" title="Close">
                <X size={14} />
              </button>
            </div>
          </div>
          <div className="mini-controls">
            <LikeButton size={16} />
            <button className="icon-btn" onClick={() => void call("prev")} aria-label="Previous">
              <SkipBack size={17} fill="currentColor" />
            </button>
            <button className="play-btn sm" onClick={() => void call("toggle")} aria-label={playing ? "Pause" : "Play"}>
              {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="nudge" />}
            </button>
            <button className="icon-btn" onClick={() => void call("next")} aria-label="Next">
              <SkipForward size={17} fill="currentColor" />
            </button>
          </div>
          <Progress />
        </div>
      </div>
    </div>
  );
}
