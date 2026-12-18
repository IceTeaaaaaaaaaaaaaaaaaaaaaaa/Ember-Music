// Top strip and sidebar.
import { ChevronLeft, ChevronRight, CircleUserRound, BarChart3, Clock3, Compass, Heart, House, MicVocal, Search, Settings as Gear, Library } from "lucide-react";
import { appStore, back, forward, nav, Route } from "../store";
import { call } from "../api";
import { Art, Glide, Logo } from "./bits";
import { modKey } from "../lib/hooks";
import { signIn } from "../actions";

export function TopBar() {
  const canBack = appStore.use((s) => s.at > 0);
  const canFwd = appStore.use((s) => s.at < s.history.length - 1);
  const account = appStore.use((s) => s.account);
  const panel = appStore.use((s) => s.panel);
  const platform = appStore.use((s) => s.platform);
  return (
    <div className={`topbar ${platform === "darwin" ? "mac" : ""}`}>
      <div className="tb-left">
        <div className="brand-mark">
          <Logo size={18} />
          <b>Ember Music</b>
        </div>
        <button className="icon-btn" disabled={!canBack} onClick={back} aria-label="Back" title="Back">
          <ChevronLeft size={19} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" disabled={!canFwd} onClick={forward} aria-label="Forward" title="Forward">
          <ChevronRight size={19} strokeWidth={1.75} />
        </button>
      </div>
      <button className="search-pill liquid" onClick={() => appStore.set({ palette: true, paletteQuery: "" })}>
        <Search size={14} />
        <span>Search songs, albums, artists</span>
        <span className="kbd">{modKey()} K</span>
      </button>
      <div className="tb-right">
        <button className={`icon-btn round liquid ${panel === "lyrics" ? "on" : ""}`} onClick={() => appStore.set({ panel: panel === "lyrics" ? null : "lyrics" })} aria-label="Lyrics" title="Lyrics">
          <MicVocal size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn round liquid" onClick={() => appStore.set({ settings: "account" })} aria-label="Settings" title="Settings">
          <Gear size={17} strokeWidth={1.75} />
        </button>
        {account.signedIn ? (
          <button className="avatar-btn icon-btn round liquid" onClick={() => appStore.set({ settings: "account" })} title={account.name}>
            <Art src={account.photo} size={26} round />
          </button>
        ) : (
          <button className="icon-btn round liquid" onClick={() => void signIn()} aria-label="Sign in" title="Sign in to YouTube Music">
            <CircleUserRound size={17} strokeWidth={1.75} />
          </button>
        )}
      </div>
    </div>
  );
}

function NavRow({ icon, label, route, active, count, color }: { icon: React.ReactNode; label: string; route: Route; active: boolean; count?: number; color?: string }) {
  return (
    <button className={`nav-row ${active ? "active" : ""}`} onClick={() => nav(route)} style={color ? ({ "--ic": color } as React.CSSProperties) : undefined}>
      {active && <Glide id="nav" className="liquid" />}
      <span className="nav-ic">{icon}</span>
      <span className="nav-label">{label}</span>
      {count !== undefined && <span className="nav-count">{count}</span>}
    </button>
  );
}

export function Sidebar() {
  const r = appStore.use((s) => s.history[s.at]);
  const liked = appStore.use((s) => s.liked.size);
  const signedIn = appStore.use((s) => s.account.signedIn);
  const ic = { size: 17, strokeWidth: 1.8 };
  return (
    <nav className="sidebar">
      <div className="side-scroll">
        <NavRow icon={<House {...ic} />} label="Home" route={{ name: "home" }} active={r.name === "home"} />
        <NavRow icon={<Compass {...ic} />} label="Explore" route={{ name: "explore" }} active={r.name === "explore"} />
        <NavRow icon={<Library {...ic} />} label="Library" route={{ name: "library" }} active={r.name === "library" || r.name === "browse"} />
        <NavRow icon={<Heart {...ic} />} label="Liked songs" route={{ name: "liked" }} active={r.name === "liked"} count={signedIn && liked ? liked : undefined} />
        <NavRow icon={<Clock3 {...ic} />} label="Recently played" route={{ name: "history" }} active={r.name === "history"} />
        <NavRow icon={<BarChart3 {...ic} />} label="Stats" route={{ name: "stats" }} active={r.name === "stats"} />
      </div>
    </nav>
  );
}

export function MobileNav() {
  const r = appStore.use((s) => s.history[s.at]);
  const tabs: { label: string; icon: React.ReactNode; route?: Route; active: boolean; run?: () => void }[] = [
    { label: "Home", icon: <House size={21} strokeWidth={1.8} />, route: { name: "home" }, active: r.name === "home" },
    { label: "Explore", icon: <Compass size={21} strokeWidth={1.8} />, route: { name: "explore" }, active: r.name === "explore" },
    { label: "Search", icon: <Search size={21} strokeWidth={1.8} />, active: r.name === "search", run: () => appStore.set({ palette: true, paletteQuery: "" }) },
    { label: "Library", icon: <Library size={21} strokeWidth={1.8} />, route: { name: "library" }, active: r.name === "library" || r.name === "liked" || r.name === "history" },
    { label: "Stats", icon: <BarChart3 size={21} strokeWidth={1.8} />, route: { name: "stats" }, active: r.name === "stats" },
  ];
  return (
    <nav className="mobile-nav liquid">
      {tabs.map((t) => (
        <button key={t.label} className={`mn-tab ${t.active ? "on" : ""}`} onClick={() => (t.run ? t.run() : t.route && nav(t.route))}>
          {t.active && <Glide id="mobile-nav" className="liquid" />}
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
