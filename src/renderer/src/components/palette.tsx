// Ctrl+K: search YouTube Music and run commands from one box.
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Compass, Heart, House, Library, ListMusic, Mic2, MicVocal, Moon, Pause, PictureInPicture2, Play, Repeat, Search, Settings2, Shuffle, SkipBack, SkipForward, Disc3, UserRound, ListPlus, Clock3, CornerDownLeft, BarChart3, Timer, TimerOff, SlidersVertical, Keyboard, Sparkles } from "lucide-react";
import type { Item, Page } from "../../../core/types";
import { call } from "../api";
import { appStore, nav, playerStore } from "../store";
import { isTrack, newPlaylist, playItem, playRadio, artistLine } from "../actions";
import { modKey } from "../lib/hooks";
import { saveQueueAsPlaylist, setSleep } from "../lib/features";
import { SCENES } from "../lib/scenes";
import { Art, spring } from "./bits";

interface Cmd {
  id: string;
  label: string;
  icon: React.ReactNode;
  hint?: string;
  run: () => void;
  keywords?: string;
}

function commands(): Cmd[] {
  const p = playerStore.get();
  const cfg = appStore.get().config;
  const m = modKey();
  return [
    { id: "toggle", label: p.playing ? "Pause" : "Play", icon: p.playing ? <Pause size={16} /> : <Play size={16} />, hint: "Space", run: () => void call("toggle") },
    { id: "next", label: "Next song", icon: <SkipForward size={16} />, hint: `${m} →`, run: () => void call("next") },
    { id: "prev", label: "Previous song", icon: <SkipBack size={16} />, hint: `${m} ←`, run: () => void call("prev") },
    { id: "like", label: p.liked ? "Unlike current song" : "Like current song", icon: <Heart size={16} />, hint: `${m} L`, run: () => void call("toggleLike") },
    { id: "shuffle", label: p.shuffle ? "Turn shuffle off" : "Turn shuffle on", icon: <Shuffle size={16} />, run: () => void call("shuffle", !p.shuffle) },
    { id: "repeat", label: `Repeat: ${p.repeat === "off" ? "all" : p.repeat === "all" ? "one" : "off"}`, icon: <Repeat size={16} />, run: () => void call("repeat") },
    { id: "np", label: "Open Now Playing", icon: <Disc3 size={16} />, hint: `${m} ⇧ N`, run: () => appStore.set({ nowPlaying: true, karaoke: false }) },
    { id: "lyrics", label: "Show lyrics", icon: <MicVocal size={16} />, keywords: "words text", run: () => appStore.set({ panel: "lyrics" }) },
    { id: "karaoke", label: "Karaoke mode", icon: <Mic2 size={16} />, keywords: "sing", run: () => appStore.set({ nowPlaying: true, karaoke: true }) },
    { id: "vocal", label: p.vocalReducer ? "Turn vocal reducer off" : "Turn vocal reducer on", icon: <Mic2 size={16} />, keywords: "karaoke instrumental", run: () => void call("vocal", !p.vocalReducer) },
    { id: "queue", label: "Show Up next", icon: <ListMusic size={16} />, keywords: "queue", run: () => appStore.set({ panel: "queue" }) },
    { id: "mini", label: "Mini player", icon: <PictureInPicture2 size={16} />, hint: `${m} ⇧ M`, run: () => void call("mini", true) },
    { id: "home", label: "Go to Home", icon: <House size={16} />, run: () => nav({ name: "home" }) },
    { id: "explore", label: "Go to Explore", icon: <Compass size={16} />, run: () => nav({ name: "explore" }) },
    { id: "liked", label: "Go to Liked songs", icon: <Heart size={16} />, keywords: "favorites", run: () => nav({ name: "liked" }) },
    { id: "library", label: "Go to Library", icon: <Library size={16} />, run: () => nav({ name: "library" }) },
    { id: "history", label: "Go to History", icon: <Clock3 size={16} />, keywords: "recent", run: () => nav({ name: "history" }) },
    { id: "newpl", label: "New playlist", icon: <ListPlus size={16} />, run: () => newPlaylist() },
    { id: "saveq", label: "Save queue as a playlist", icon: <ListPlus size={16} />, keywords: "up next", run: () => saveQueueAsPlaylist() },
    { id: "stats", label: "Your listening stats", icon: <BarChart3 size={16} />, keywords: "top songs artists minutes", run: () => nav({ name: "stats" }) },
    ...[15, 30, 60].map((n) => ({ id: "sleep" + n, label: `Sleep timer: ${n} minutes`, icon: <Timer size={16} />, keywords: "stop pause night", run: () => setSleep(n) })),
    { id: "sleepend", label: "Sleep timer: end of this song", icon: <Timer size={16} />, keywords: "stop pause night", run: () => setSleep("end") },
    ...(playerStore.get().sleepAt || playerStore.get().sleepEnd ? [{ id: "sleepoff", label: "Turn off sleep timer", icon: <TimerOff size={16} />, run: () => setSleep(0) }] : []),
    ...SCENES.map((sc) => ({ id: 'scene-' + sc.id, label: 'Theme: ' + sc.name, icon: <Sparkles size={16} />, keywords: 'background theme season ' + sc.text, run: () => { const c = appStore.get().config; if (c) void call('setConfig', { appearance: { ...c.appearance, scene: sc.id } }); } })),
    { id: "eq", label: "Equalizer", icon: <SlidersVertical size={16} />, keywords: "bass treble sound eq", run: () => appStore.set({ settings: "sound" }) },
    { id: "keys", label: "Keyboard shortcuts", icon: <Keyboard size={16} />, keywords: "keys hotkeys", run: () => appStore.set({ settings: "shortcuts" }) },
    {
      id: "theme",
      label: cfg?.appearance.theme === "light" ? "Switch to dark mode" : "Switch to light mode",
      icon: <Moon size={16} />,
      keywords: "theme appearance",
      run: () => cfg && void call("setConfig", { appearance: { ...cfg.appearance, theme: cfg.appearance.theme === "light" ? "dark" : "light" } }),
    },
    { id: "settings", label: "Settings", icon: <Settings2 size={16} />, hint: `${m} ,`, run: () => appStore.set({ settings: "account" }) },
  ];
}

type Row = { kind: "cmd"; cmd: Cmd } | { kind: "item"; item: Item } | { kind: "search"; q: string };

let opens = 0;
export function CommandPalette() {
  const open = appStore.use((s) => s.palette);
  // A fresh key per opening, so reopening during the fade-out starts clean.
  const key = useMemo(() => (open ? ++opens : opens), [open]);
  return <AnimatePresence>{open && <PaletteBody key={key} />}</AnimatePresence>;
}

function PaletteBody() {
  const [q, setQ] = useState(appStore.get().paletteQuery);
  const [results, setResults] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const close = () => appStore.set({ palette: false });

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return setResults([]);
    setBusy(true);
    const id = setTimeout(async () => {
      try {
        const page: Page = await call("search", query);
        if (q.trim() !== query) return;
        const seen = new Set<string>();
        setResults(
          page.shelves
            .flatMap((s) => s.items)
            .filter((i) => !seen.has(i.id) && seen.add(i.id))
            .slice(0, 9),
        );
      } catch {
        setResults([]);
      } finally {
        setBusy(false);
      }
    }, 220);
    return () => clearTimeout(id);
  }, [q]);

  const rows: Row[] = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const cmds = commands().filter((c) => !ql || `${c.label} ${c.keywords ?? ""}`.toLowerCase().includes(ql));
    const out: Row[] = [];
    if (ql) out.push({ kind: "search", q: q.trim() });
    out.push(...results.map((item) => ({ kind: "item" as const, item })));
    out.push(...cmds.slice(0, ql ? 5 : 12).map((cmd) => ({ kind: "cmd" as const, cmd })));
    return out;
  }, [q, results]);

  useEffect(() => setSel(0), [rows.length, q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-row="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const runRow = (r: Row, alt = false) => {
    close();
    if (r.kind === "cmd") r.cmd.run();
    else if (r.kind === "search") nav({ name: "search", q: r.q });
    else if (isTrack(r.item)) void playRadio(r.item);
    else if (alt) void playItem(r.item);
    else nav({ name: "browse", id: r.item.id, title: r.item.title });
  };

  let lastGroup = "";
  return (
    <motion.div className="scrim top" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={close}>
      <motion.div className="palette modal-glass" initial={{ opacity: 0, scale: 0.96, y: -8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring} onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-input">
          <Search size={18} />
          <input
            autoFocus
            value={q}
            placeholder="Search YouTube Music or type a command"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(rows.length - 1, s + 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
              else if (e.key === "Enter" && rows[sel]) (e.preventDefault(), runRow(rows[sel], e.shiftKey));
            }}
          />
          {busy && <span className="spinner" style={{ width: 16, height: 16 }} />}
        </div>
        <div className="pal-list" ref={listRef}>
          {rows.map((r, i) => {
            const group = r.kind === "cmd" ? "Commands" : r.kind === "item" ? "YouTube Music" : "";
            const head = group && group !== lastGroup ? <div className="pal-group">{group}</div> : null;
            lastGroup = group || lastGroup;
            return (
              <div key={i}>
                {head}
                <button data-row={i} className={`pal-row ${i === sel ? "sel" : ""}`} onMouseMove={() => setSel(i)} onClick={() => runRow(r)}>
                  {r.kind === "cmd" ? (
                    <>
                      <span className="pal-ic">{r.cmd.icon}</span>
                      <span className="pal-label">{r.cmd.label}</span>
                      {r.cmd.hint && <kbd>{r.cmd.hint}</kbd>}
                    </>
                  ) : r.kind === "search" ? (
                    <>
                      <span className="pal-ic">
                        <Search size={16} />
                      </span>
                      <span className="pal-label">
                        Search for “<strong>{r.q}</strong>”
                      </span>
                      <CornerDownLeft size={14} className="faint" />
                    </>
                  ) : (
                    <>
                      <Art src={r.item.thumb} size={34} round={r.item.kind === "artist"} />
                      <span className="pal-label two">
                        <span>{r.item.title}</span>
                        <small>
                          {r.item.kind === "artist" ? <UserRound size={11} /> : null} {r.item.kind[0].toUpperCase() + r.item.kind.slice(1)}
                          {artistLine(r.item) && r.item.kind !== "artist" ? ` · ${artistLine(r.item)}` : ""}
                        </small>
                      </span>
                      {i === sel && <span className="pal-hint">{isTrack(r.item) ? "Play" : "Open · ⇧ Play"}</span>}
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </motion.div>
    </motion.div>
  );
}
