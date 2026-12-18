// Real liquid glass for the Ember apps, via glassy-liquid (MIT, github.com/9und30/glassy-liquid).
// Every element with the `liquid` (Music, Launcher, Design) or `lq` (Notes) class becomes a refracting
// glass surface; the CSS in ember-ui.css stays as the fallback and steps aside once `gl-on` is set.
// Shared by all Ember apps: Ember Music is the source, the others copy it with `npm run sync-ui`.
import { glass, type GlassOptions, type GlassSurface } from "glassy-liquid";

const SELECTOR = ".liquid, .lq";
const live = new Map<HTMLElement, GlassSurface>();

// Flatter than iOS: a thin rim, soft light, little bend, no drop shadow (the CSS adds a quiet one).
const BASE: GlassOptions = { material: "regular", bezel: 10, specular: 0.55, refraction: 6, profile: "squircle", shadow: false };

function options(el: HTMLElement): GlassOptions {
  const cs = getComputedStyle(el);
  const r = parseFloat(cs.borderTopLeftRadius) || 0;
  const h = el.offsetHeight || 0;
  const radius: GlassOptions["radius"] = el.matches(".icon-btn.round, .hh-ico") ? "circle" : h && r * 2 >= h ? "capsule" : r;
  // the home action icons keep their warm accent tint (CSS vars don't reach the glass, so resolve it)
  const rgb = getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb").trim() || "255, 159, 10";
  const accent = el.matches(".hh-ico, .hh-pill");
  return { ...BASE, radius, tint: accent ? `rgba(${rgb}, 0.22)` : null };
}

// Elements that are hidden (e.g. the phone bottom bar on desktop) get their glass once they have a size,
// so the shape is read from the real layout.
const waiting = new ResizeObserver((entries) => {
  for (const e of entries) {
    const el = e.target as HTMLElement;
    if (el.offsetWidth && el.offsetHeight) {
      waiting.unobserve(el);
      if (el.isConnected && el.matches(SELECTOR)) attach(el);
    }
  }
});

function attach(el: HTMLElement) {
  if (live.has(el)) return;
  if (!el.offsetWidth || !el.offsetHeight) {
    waiting.observe(el);
    return;
  }
  try {
    live.set(el, glass(el, options(el)));
    el.classList.add("gl-on");
  } catch (err) {
    console.warn("liquid glass unavailable", err);
  }
}

function sweep(root: ParentNode) {
  if (root instanceof HTMLElement && root.matches(SELECTOR)) attach(root);
  root.querySelectorAll<HTMLElement>(SELECTOR).forEach(attach);
}

function prune() {
  for (const [el, s] of live) {
    const gone = !el.isConnected || !el.matches(SELECTOR);
    // React may replace an element's children (e.g. a reused button gets new content), dropping the glass layer
    const lostLayer = !gone && !el.querySelector(":scope > gl-fx");
    if (gone || lostLayer) {
      s.destroy();
      live.delete(el);
      el.classList.remove("gl-on");
      if (lostLayer) attach(el);
    }
  }
}

let started = false;
export function startLiquidGlass() {
  if (started || typeof document === "undefined") return;
  started = true;
  // Respect "reduce transparency" and the CSS fallback when the user turns it off.
  if (matchMedia("(prefers-reduced-transparency: reduce)").matches) return;
  sweep(document.body);
  new MutationObserver((records) => {
    let removed = false;
    for (const r of records) {
      if (r.type === "attributes") {
        const el = r.target as HTMLElement;
        if (el.matches(SELECTOR)) attach(el);
        else removed = true;
        continue;
      }
      r.addedNodes.forEach((n) => n instanceof HTMLElement && sweep(n));
      if (r.removedNodes.length) removed = true;
    }
    if (removed) prune();
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
}
