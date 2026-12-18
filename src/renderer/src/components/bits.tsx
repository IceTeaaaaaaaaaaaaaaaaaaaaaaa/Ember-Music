// Small shared pieces: logo, backdrop, artwork, vinyl, toasts, menus, dialog, switch.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronRight, CircleAlert, Info, Music2 } from "lucide-react";
import { appStore, MenuItem } from "../store";
import { makeScene, resolveScene, SCENES, SceneId } from "../lib/scenes";

export const spring = { type: "spring" as const, stiffness: 400, damping: 30 };
export const glideSpring = { type: "spring" as const, stiffness: 520, damping: 40 };

/** The selection highlight that slides between the items of one group (tabs, sidebar rows, segments). */
export function Glide({ id, className = "" }: { id: string; className?: string }) {
  return <motion.span layoutId={id} className={`glide ${className}`} transition={glideSpring} aria-hidden />;
}

const FLAME = "M12 2.2c.5 3.1-1.3 4.9-3 6.7C7.3 10.6 6 12.4 6 14.9 6 18.4 8.7 21 12 21s6-2.6 6-6.1c0-2.4-1.1-4.2-2.4-5.6-.2 1.6-.9 2.8-2.1 3.4.5-3.9-.6-7.4-1.5-9.5Z";
const FLAME_INNER = "M12 21c-1.9 0-3.3-1.4-3.3-3.3 0-1.6 1-2.6 2-3.6.6-.6 1.1-1.3 1.3-2.2 1.6 1.2 3.3 3 3.3 5.8 0 1.9-1.4 3.3-3.3 3.3Z";

export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d={FLAME} fill="#ff9f0a" />
      <path d={FLAME_INNER} fill="#ffd60a" />
    </svg>
  );
}

export const GLOW_LEVELS = [
  { id: "soft", label: "Soft", value: 0.75 },
  { id: "normal", label: "Normal", value: 1.1 },
  { id: "strong", label: "Strong", value: 1.6 },
  { id: "max", label: "Max", value: 2.2 },
];

/** The room behind the glass: drifting glow light plus the chosen animated scene. */
export function Backdrop() {
  const colors = appStore.use((s) => s.artColors);
  const a = appStore.use((s) => s.config?.appearance);
  const scene = resolveScene(a?.scene ?? "auto");
  const info = SCENES.find((x) => x.id === scene);
  const glow = GLOW_LEVELS.find((g) => g.id === (a?.glow ?? "strong"))?.value ?? 1.6;
  const art = (a?.artGlow ?? true) && colors ? colors.map((c) => c.join(",")) : null;
  const g = info?.glow ?? art;
  const style = { "--glow": glow, ...(g ? { "--g1": g[0], "--g2": g[1], "--g3": g[2] } : {}) } as React.CSSProperties;
  return (
    <div className={`backdrop scene-${scene} ${g ? "tinted" : ""}`} style={style} aria-hidden>
      <div className="blob b1" />
      <div className="blob b2" />
      <div className="blob b3" />
      {scene !== "glow" && <SceneCanvas key={scene} id={scene} />}
    </div>
  );
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 37;
};

/** One canvas, one animation loop; pauses when the window is hidden, draws once for reduced motion. */
export function SceneCanvas({ id, className = "scene", page: fixed, zoom = 1, maxFps = 60, live = true }: { id: SceneId; className?: string; page?: string; zoom?: number; maxFps?: number; live?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const route = appStore.use((s) => (s.nowPlaying ? "np" : JSON.stringify(s.history[s.at])));
  const seedTarget = useRef(0);
  seedTarget.current = hash(fixed ?? route);
  useEffect(() => {
    const cv = ref.current;
    const make = makeScene[id];
    if (!cv || !make) return;
    const ctx = cv.getContext("2d")!;
    const scene = make();
    const still = !live || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const r = cv.getBoundingClientRect();
      w = Math.max(1, r.width) / zoom;
      h = Math.max(1, r.height) / zoom;
      cv.width = Math.round(w * zoom * dpr);
      cv.height = Math.round(h * zoom * dpr);
      ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    const ptr = { x: 0.5, y: 0.4, tx: 0.5, ty: 0.4 };
    const move = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      ptr.tx = (e.clientX - r.left) / r.width;
      ptr.ty = (e.clientY - r.top) / r.height;
    };
    window.addEventListener("pointermove", move, { passive: true });
    let seed = seedTarget.current;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let accent = "255,159,10";
    let light = false;
    let styleAt = -1e9;
    let floor = h;
    const step = 1 / Math.min(maxFps, scene.fps ?? 60);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc < step * 0.9 && !still) return;
      const fdt = Math.min(0.1, acc);
      acc = 0;
      if (now - styleAt > 1000) {
        styleAt = now;
        accent = getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb").replace(/\s/g, "") || accent;
        light = document.documentElement.classList.contains("light");
        const pb = fixed === undefined ? document.querySelector(".player-bar") : null;
        floor = pb ? Math.min(h, (pb.getBoundingClientRect().top - cv.getBoundingClientRect().top) / zoom) : h;
      }
      const k = 1 - Math.exp(-fdt * 3);
      ptr.x += (ptr.tx - ptr.x) * k;
      ptr.y += (ptr.ty - ptr.y) * k;
      seed += (seedTarget.current - seed) * (1 - Math.exp(-fdt * 1.4));
      ctx.clearRect(0, 0, w, h);
      scene.draw({ ctx, w, h, t: now / 1000, dt: fdt, mx: ptr.x, my: ptr.y, px: ptr.x * 2 - 1, py: ptr.y * 2 - 1, seed, page: seedTarget.current, accent, light, floor, unit: 1 / zoom });
      if (still) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(loop);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [id, zoom, maxFps, live]);
  return <motion.canvas ref={ref} className={className} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2 }} />;
}

export function Art({ src, size, round, className = "", alt = "" }: { src?: string; size?: number; round?: boolean; className?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const style = size ? { width: size, height: size } : undefined;
  return (
    <div className={`art ${round ? "round" : ""} ${className}`} style={style}>
      {src && !failed ? <img key={src} src={src} alt={alt} loading="lazy" draggable={false} onLoad={(e) => e.currentTarget.classList.add("loaded")} onError={() => setFailed(true)} /> : <Music2 size={size ? Math.max(14, size / 3) : 28} strokeWidth={1.5} />}
    </div>
  );
}

/** A spinning record with the album art as its label. */
export function Vinyl({ src, spinning, size, beat = 0 }: { src?: string; spinning: boolean; size: number; beat?: number }) {
  return (
    <div className={`vinyl ${spinning ? "spinning" : ""}`} style={{ width: size, height: size, ["--beat" as string]: beat.toFixed(3) }}>
      <div className="vinyl-disc">
        <div className="vinyl-grooves" />
        <div className="vinyl-label">{src ? <img src={src} alt="" draggable={false} /> : <Logo size={size * 0.12} />}</div>
        <div className="vinyl-hole" />
      </div>
      <div className="vinyl-sheen" />
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? "on" : ""}`} onClick={() => onChange(!on)}>
      <motion.span className="knob" layout transition={spring} />
    </button>
  );
}

export function Toasts() {
  const toasts = appStore.use((s) => s.toasts);
  return (
    <div className="toasts">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className={`toast glass ${t.kind}`} initial={{ opacity: 0, y: 14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.97 }} transition={spring}>
            {t.kind === "error" ? <CircleAlert size={16} /> : t.kind === "info" ? <Info size={16} /> : <Check size={16} />}
            <span>{t.text}</span>
            {t.action && (
              <button className="toast-action" onClick={() => (t.action!.run(), appStore.set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })))}>
                {t.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function MenuList({ items, x, y, onClose, sub }: { items: MenuItem[]; x: number; y: number; onClose: () => void; sub?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [open, setOpen] = useState<{ i: number; x: number; y: number } | null>(null);
  const [active, setActive] = useState(-1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let nx = x,
      ny = y;
    if (nx + r.width > innerWidth - 8) nx = sub ? x - r.width - 236 : innerWidth - r.width - 8; // submenus flip to the parent's left
    if (ny + r.height > innerHeight - 8) ny = Math.max(8, innerHeight - r.height - 8);
    setPos({ x: Math.max(8, nx), y: ny });
  }, [x, y, sub]);
  const enabled = items.map((it, i) => (!it.separator && !it.disabled ? i : -1)).filter((i) => i >= 0);
  useEffect(() => {
    if (sub) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const k = enabled.indexOf(active);
        setActive(enabled[(k + (e.key === "ArrowDown" ? 1 : -1) + enabled.length) % enabled.length]);
      } else if (e.key === "Enter" && active >= 0) {
        e.preventDefault();
        const it = items[active];
        if (it.submenu) {
          const el = ref.current?.children[active] as HTMLElement | undefined;
          const r = el?.getBoundingClientRect();
          if (r) setOpen({ i: active, x: r.right + 4, y: r.top - 6 });
        } else {
          onClose();
          it.onClick?.();
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <>
      <motion.div ref={ref} className="menu glass" role="menu" style={{ left: pos.x, top: pos.y }} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.12 }} onMouseDown={(e) => e.stopPropagation()}>
        {items.map((it, i) =>
          it.separator ? (
            <div key={i} className="menu-sep" />
          ) : (
            <button
              key={i}
              role="menuitem"
              className={`menu-item ${it.danger ? "danger" : ""} ${active === i ? "active" : ""} ${open?.i === i ? "open" : ""}`}
              disabled={it.disabled}
              onMouseEnter={(e) => {
                setActive(i);
                if (it.submenu) {
                  const r = e.currentTarget.getBoundingClientRect();
                  setOpen({ i, x: r.right + 4, y: r.top - 6 });
                } else setOpen(null);
              }}
              onClick={(e) => {
                if (it.submenu) {
                  const r = e.currentTarget.getBoundingClientRect();
                  setOpen({ i, x: r.right + 4, y: r.top - 6 });
                  return;
                }
                onClose();
                it.onClick?.();
              }}
            >
              <span className="menu-icon">{it.checked !== undefined ? it.checked ? <Check size={15} /> : null : it.icon}</span>
              <span className="menu-label">{it.label}</span>
              {it.hint && <span className="menu-hint">{it.hint}</span>}
              {it.submenu && <ChevronRight size={14} className="menu-chev" />}
            </button>
          ),
        )}
      </motion.div>
      {open && items[open.i]?.submenu && <MenuList items={items[open.i].submenu!()} x={open.x} y={open.y} onClose={onClose} sub />}
    </>
  );
}

export function ContextMenu() {
  const menu = appStore.use((s) => s.menu);
  useEffect(() => {
    if (!menu) return;
    const close = () => appStore.set({ menu: null });
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [menu]);
  if (!menu) return null;
  return <MenuList items={menu.items} x={menu.x} y={menu.y} onClose={() => appStore.set({ menu: null })} />;
}

export function Dialog() {
  const d = appStore.use((s) => s.dialog);
  const [value, setValue] = useState("");
  useEffect(() => setValue(d?.value ?? ""), [d]);
  const close = () => appStore.set({ dialog: null });
  const submit = () => {
    if (d?.label && !value.trim()) return;
    d?.onSubmit(value);
    close();
  };
  return (
    <AnimatePresence>
      {d && (
        <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={close}>
          <motion.form
            className="dialog modal-glass"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={spring}
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={(e) => (e.preventDefault(), submit())}
            onKeyDown={(e) => e.key === "Escape" && close()}
          >
            <h3>{d.title}</h3>
            {d.label ? (
              <input className="input" autoFocus placeholder={d.label} value={value} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <p className="muted">This can't be undone.</p>
            )}
            <div className="dialog-actions">
              <button type="button" className="btn ghost" onClick={close}>
                Cancel
              </button>
              <button type="submit" className={`btn ${d.confirm === "Delete" ? "danger" : "primary"}`} autoFocus={!d.label}>
                {d.confirm}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Animated "playing" bars shown next to the current row. */
export function Bars({ paused }: { paused?: boolean }) {
  return (
    <span className={`bars ${paused ? "paused" : ""}`} aria-label="Playing">
      <i />
      <i />
      <i />
    </span>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} />;
}

export function Empty({ icon, title, text, action }: { icon: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}
