import { useEffect, useRef } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { X } from "lucide-react";
import { call, on } from "./api";
import { appStore, playerStore, timeStore, toast, back, forward, nav } from "./store";
import { applyAppearance } from "./lib/theme";
import { resolveScene } from "./lib/scenes";
import { PanelRain } from "./components/raindrops";
import { artColors } from "./lib/color";
import { refreshLibrary } from "./actions";
import { Backdrop, ContextMenu, Dialog, Glide, Toasts } from "./components/bits";
import { MobileNav, Sidebar, TopBar } from "./components/chrome";
import { MiniPlayer, PlayerBar, QueueList } from "./components/player";
import { LyricsView, NowPlaying } from "./components/nowplaying";
import { CommandPalette } from "./components/palette";
import { Settings } from "./components/settings";
import { RoutePage } from "./pages/pages";
import { useCurrent } from "./lib/hooks";

/** Wire main-process events into the stores. Shared by the main window and the mini player. */
// Light on the glass follows the pointer, as in Ember Notes.
function useSheen() {
  useEffect(() => {
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        for (const el of document.querySelectorAll<HTMLElement>(".panel, .glass, .settings-win, .palette")) {
          const r = el.getBoundingClientRect();
          el.style.setProperty("--mx", `${e.clientX - r.left}px`);
          el.style.setProperty("--my", `${e.clientY - r.top}px`);
        }
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => (cancelAnimationFrame(raf), window.removeEventListener("pointermove", onMove));
  }, []);
}

function useBridge() {
  useEffect(() => {
    void call("state").then((s) => {
      playerStore.set(s);
      timeStore.set({ position: s.position, duration: s.duration, playing: s.playing, buffering: s.buffering, ad: s.ad, at: performance.now() });
    });
    void call("config").then((c) => appStore.set({ config: c }));
    void call("account").then((a) => appStore.set({ account: a }));
    void call("version").then((v) => appStore.set({ version: v }));
    void call("platform").then((p) => appStore.set({ platform: p }));
    void call("updateStatus").then((u) => appStore.set({ update: u }));
    const offs = [
      on("player", (s) => {
        playerStore.set(s);
        timeStore.set({ position: s.position, duration: s.duration, playing: s.playing, buffering: s.buffering, ad: s.ad, at: performance.now() });
      }),
      on("time", (t) => timeStore.set({ ...t, at: performance.now() })),
      on("config", (c) => appStore.set({ config: c })),
      on("account", (a) => {
        const was = appStore.get().account.signedIn;
        appStore.set({ account: a });
        if (a.signedIn) void refreshLibrary();
        if (was !== a.signedIn) appStore.set((s) => ({ refreshKey: s.refreshKey + 1 }));
      }),
      on("update", (u) => {
        appStore.set({ update: u });
        if (u.state === "ready") toast(`Ember Music ${u.version} is ready`, "info", { label: "Restart", run: () => void call("installUpdate") });
      }),
      on("toast", (t) => toast(t.text, t.kind)),
      on("fullscreen", (f) => appStore.set({ fullscreen: f })),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  const cfg = appStore.use((s) => s.config);
  useEffect(() => {
    if (!cfg) return;
    applyAppearance(cfg.appearance);
    if (cfg.appearance.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const f = () => applyAppearance(cfg.appearance);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [cfg]);

  // Album colors for the glow.
  const t = useCurrent();
  useEffect(() => {
    if (!t?.thumb) return appStore.set({ artColors: null });
    let alive = true;
    artColors(t.thumb)
      .then((c) => alive && appStore.set({ artColors: c }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [t?.thumb]);
}

function useShortcuts() {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]");
      const mod = e.ctrlKey || e.metaKey;
      const s = appStore.get();
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        appStore.set({ palette: !s.palette, paletteQuery: "" });
        return;
      }
      if (mod && e.key === ",") return void (e.preventDefault(), appStore.set({ settings: "account" }));
      if (typing || s.palette || s.dialog || s.settings) return;
      if (e.key === " ") {
        e.preventDefault();
        void call("toggle");
      } else if (mod && e.key === "ArrowRight") void call("next");
      else if (mod && e.key === "ArrowLeft") void call("prev");
      else if (e.altKey && e.key === "ArrowLeft") back();
      else if (e.altKey && e.key === "ArrowRight") forward();
      else if (!mod && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        const p = timeStore.get();
        const tgt = Math.max(0, p.position + (e.key === "ArrowRight" ? 10 : -10));
        timeStore.set({ position: tgt, at: performance.now() });
        void call("seek", tgt);
      } else if (mod && e.key.toLowerCase() === "l") void call("toggleLike").catch(() => toast("Sign in to YouTube Music to like songs", "info"));
      else if (mod && e.shiftKey && e.key.toLowerCase() === "n") appStore.set({ nowPlaying: !s.nowPlaying, karaoke: false });
      else if (mod && e.shiftKey && e.key.toLowerCase() === "m") void call("mini", true);
      else if (mod && e.key.toLowerCase() === "f") (e.preventDefault(), appStore.set({ palette: true, paletteQuery: "" }));
      else if (e.key === "ArrowUp" && mod) void call("volume", Math.min(1, playerStore.get().volume + 0.05));
      else if (e.key === "ArrowDown" && mod) void call("volume", Math.max(0, playerStore.get().volume - 0.05));
      else if (e.key === "Escape") {
        if (s.karaoke) {
          if (s.fullscreen) void call("fullscreen", false);
          appStore.set({ karaoke: false });
        } else if (s.nowPlaying) appStore.set({ nowPlaying: false });
        else if (s.panel) appStore.set({ panel: null });
      }
    };
    const mouse = (e: MouseEvent) => {
      if (e.button === 3) back();
      if (e.button === 4) forward();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mouseup", mouse);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mouseup", mouse);
    };
  }, []);
}

function SidePanel() {
  const panel = appStore.use((s) => s.panel);
  const t = useCurrent();
  return (
    <AnimatePresence initial={false}>
      {panel && (
        <motion.aside className="side-panel panel" initial={{ width: 0, opacity: 0 }} animate={{ width: 340, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 400, damping: 36 }}>
          <div className="sp-inner">
            <div className="sp-head">
              <div className="sp-tabs">
                <button className={`pill-tab ${panel === "queue" ? "on" : ""}`} onClick={() => appStore.set({ panel: "queue" })}>
                  {panel === "queue" && <Glide id="sp-tab" />}
                  Up next
                </button>
                <button className={`pill-tab ${panel === "lyrics" ? "on" : ""}`} onClick={() => appStore.set({ panel: "lyrics" })}>
                  {panel === "lyrics" && <Glide id="sp-tab" />}
                  Lyrics
                </button>
              </div>
              <button className="icon-btn" onClick={() => appStore.set({ panel: null })} aria-label="Close panel">
                <X size={16} />
              </button>
            </div>
            {panel === "queue" ? <QueueList dense /> : <LyricsView track={t} variant="panel" />}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function Main() {
  const r = appStore.use((s) => s.history[s.at]);
  const at = appStore.use((s) => s.at);
  const scroller = useRef<HTMLDivElement>(null);
  const scrolls = useRef(new Map<number, number>());
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = scrolls.current.get(at) ?? 0;
    const save = () => scrolls.current.set(at, el.scrollTop);
    el.addEventListener("scroll", save, { passive: true });
    return () => el.removeEventListener("scroll", save);
  }, [at]);
  return (
    <main className="content panel">
      <div className="content-scroll" ref={scroller}>
        <motion.div className="route" key={at + JSON.stringify(r)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}>
          <RoutePage r={r} />
        </motion.div>
      </div>
    </main>
  );
}

export function App() {
  useBridge();
  useShortcuts();
  useSheen();
  const collapsed = false;
  const rain = appStore.use((s) => resolveScene(s.config?.appearance.scene ?? "auto") === "rain");
  const platform = appStore.use((s) => s.platform);
  useEffect(() => {
    document.documentElement.classList.add(`platform-${platform}`);
  }, [platform]);
  useEffect(() => {
    if (appStore.get().account.signedIn) void refreshLibrary();
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <Backdrop />
      <svg className="lq-defs" width="0" height="0" aria-hidden>
        <filter id="lq-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.006 0.01" numOctaves="2" seed="7" result="n" />
          <feGaussianBlur in="n" stdDeviation="2" result="s" />
          <feDisplacementMap in="SourceGraphic" in2="s" scale="22" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div className={`shell ${collapsed ? "collapsed" : ""}`}>
        <TopBar />
        <div className="workspace">
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.div className="sidebar-shell" initial={{ width: 0, marginRight: -10, opacity: 0 }} animate={{ width: 220, marginRight: 0, opacity: 1 }} exit={{ width: 0, marginRight: -10, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 40 }}>
                <Sidebar />
              </motion.div>
            )}
          </AnimatePresence>
          <Main />
          <SidePanel />
        </div>
        <PlayerBar />
        <MobileNav />
        {rain && <PanelRain />}
        <NowPlaying />
      </div>
      <CommandPalette />
      <Settings />
      <Dialog />
      <ContextMenu />
      <Toasts />
    </MotionConfig>
  );
}

export function MiniApp() {
  useBridge();
  useEffect(() => {
    document.documentElement.classList.add("mini-root");
  }, []);
  return <MiniPlayer />;
}

export { nav };
