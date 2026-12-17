// Top strip and sidebar.
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, CircleUserRound, BarChart3, Clock3, Compass, Disc3, Heart, House, MicVocal, Moon, PanelLeft, PictureInPicture2, Plus, Search, Settings as Gear, Sun, UsersRound, ListMusic, Library } from "lucide-react";
import { appStore, back, forward, nav, openMenu, Route } from "../store";
import { call } from "../api";
import { Art, Glide, Logo } from "./bits";
import { modKey } from "../lib/hooks";
import { itemMenu, newPlaylist, signIn } from "../actions";
import { isLight } from "../lib/theme";

export function TopBar() {
  const canBack = appStore.use((s) => s.at > 0);
  const canFwd = appStore.use((s) => s.at < s.history.length - 1);
  const account = appStore.use((s) => s.account);
  const theme = appStore.use((s) => s.config?.appearance.theme ?? "dark");
  const collapsed = appStore.use((s) => s.config?.sidebarCollapsed ?? false);
  const panel = appStore.use((s) => s.panel);
  const platform = appStore.use((s) => s.platform);
  const light = isLight(theme);
  const setTheme = () => {
    const cfg = appStore.get().config;
    if (!cfg) return;
    void call("setConfig", { appearance: { ...cfg.appearance, theme: light ? "dark" : "light" } });
  };
  return (
    <div className={`topbar ${platform === "darwin" ? "mac" : ""}`}>
      <div className="tb-left">
        <div className="brand-mark">
          <Logo size={18} />
          <b>Ember Music</b>
        </div>
        <button className="icon-btn" onClick={() => void call("setConfig", { sidebarCollapsed: !collapsed })} aria-label="Toggle sidebar" title="Toggle sidebar">
          <PanelLeft size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" disabled={!canBack} onClick={back} aria-label="Back" title="Back">
          <ChevronLeft size={19} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" disabled={!canFwd} onClick={forward} aria-label="Forward" title="Forward">
          <ChevronRight size={19} strokeWidth={1.75} />
        </button>
      </div>
      <button className="search-pill" onClick={() => appStore.set({ palette: true, paletteQuery: "" })}>
        <Search size={14} />
        <span>Search songs, albums, artists</span>
        <span className="kbd">{modKey()} K</span>
      </button>
      <div className="tb-right">
        <button className={`icon-btn ${panel === "lyrics" ? "on" : ""}`} onClick={() => appStore.set({ panel: panel === "lyrics" ? null : "lyrics" })} aria-label="Lyrics" title="Lyrics">
          <MicVocal size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" onClick={() => void call("mini", true)} aria-label="Mini player" title="Mini player">
          <PictureInPicture2 size={17} strokeWidth={1.75} />
        </button>
        <button className="icon-btn" onClick={setTheme} aria-label="Switch theme" title={light ? "Dark mode" : "Light mode"}>
          {light ? <Moon size={17} strokeWidth={1.75} /> : <Sun size={17} strokeWidth={1.75} />}
        </button>
        <button className="icon-btn" onClick={() => appStore.set({ settings: "account" })} aria-label="Settings" title="Settings">
          <Gear size={17} strokeWidth={1.75} />
        </button>
        {account.signedIn ? (
          <button className="avatar-btn" onClick={() => appStore.set({ settings: "account" })} title={account.name}>
            <Art src={account.photo} size={26} round />
          </button>
        ) : (
          <button className="icon-btn" onClick={() => void signIn()} aria-label="Sign in" title="Sign in to YouTube Music">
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
      {active && <Glide id="nav" />}
      <span className="nav-ic">{icon}</span>
      <span className="nav-label">{label}</span>
      {count !== undefined && <span className="nav-count">{count}</span>}
    </button>
  );
}

export function Sidebar() {
  const r = appStore.use((s) => s.history[s.at]);
  const playlists = appStore.use((s) => s.playlists);
  const liked = appStore.use((s) => s.liked.size);
  const signedIn = appStore.use((s) => s.account.signedIn);
  const is = (name: string, tab?: string) => r.name === name && (!tab || (r as { tab?: string }).tab === tab || (!(r as { tab?: string }).tab && tab === "playlists"));
  const own = playlists.filter((p) => p.id !== "VLLM" && p.id !== "VLSE");
  return (
    <nav className="sidebar panel">
      <div className="side-scroll">
        <NavRow icon={<House size={16} strokeWidth={1.75} />} label="Home" route={{ name: "home" }} active={r.name === "home"} />
        <NavRow icon={<Compass size={16} strokeWidth={1.75} />} label="Explore" route={{ name: "explore" }} active={r.name === "explore"} />
        <div className="side-label">Your music</div>
        <NavRow icon={<Heart size={16} strokeWidth={1.75} />} label="Liked songs" route={{ name: "liked" }} active={r.name === "liked"} count={signedIn && liked ? liked : undefined} />
        <NavRow icon={<ListMusic size={16} strokeWidth={1.75} />} label="Playlists" route={{ name: "library", tab: "playlists" }} active={is("library", "playlists")} />
        <NavRow icon={<Disc3 size={16} strokeWidth={1.75} />} label="Albums" route={{ name: "library", tab: "albums" }} active={is("library", "albums")} />
        <NavRow icon={<UsersRound size={16} strokeWidth={1.75} />} label="Artists" route={{ name: "library", tab: "artists" }} active={is("library", "artists")} />
        <NavRow icon={<Clock3 size={16} strokeWidth={1.75} />} label="History" route={{ name: "history" }} active={r.name === "history"} />
        <NavRow icon={<BarChart3 size={16} strokeWidth={1.75} />} label="Stats" route={{ name: "stats" }} active={r.name === "stats"} />
        <div className="side-label with-action">
          <span>Playlists</span>
          {signedIn && (
            <button className="icon-btn xs" onClick={() => newPlaylist()} aria-label="New playlist" title="New playlist">
              <Plus size={14} />
            </button>
          )}
        </div>
        {!signedIn ? (
          <div className="side-connect">
            <p>Sign in to see your playlists.</p>
            <button className="btn primary sm" onClick={() => void signIn()}>
              Connect YouTube Music
            </button>
          </div>
        ) : (
          own.map((p) => (
            <button
              key={p.id}
              className={`nav-row pl ${r.name === "browse" && (r as { id: string }).id === p.id ? "active" : ""}`}
              onClick={() => nav({ name: "browse", id: p.id })}
              onContextMenu={(e) => openMenu(e, itemMenu(p))}
              title={p.title}
            >
              {r.name === "browse" && (r as { id: string }).id === p.id && <Glide id="nav" />}
              <Art src={p.thumb} size={24} />
              <span className="nav-label">{p.title}</span>
            </button>
          ))
        )}
      </div>
      <SidebarFoot />
    </nav>
  );
}

// Bottom of the sidebar, as in Ember Notes: MCP status and a settings button.
function SidebarFoot() {
  const [mcp, setMcp] = useState<{ running: boolean } | null>(null);
  useEffect(() => {
    void call("mcpInfo").then(setMcp);
    return window.ember.on("mcp", setMcp);
  }, []);
  const on = !!mcp?.running;
  return (
    <div className="sidebar-foot">
      <button className="ai-chip" onClick={() => appStore.set({ settings: "integrations" })} title="AI agents (MCP server)">
        <span className={`dot ${on ? "live" : ""}`} />
        {on ? "MCP on" : "MCP off"}
      </button>
      <button className="icon-btn" onClick={() => appStore.set({ settings: "account" })} aria-label="Settings" title="Settings">
        <Gear size={15} strokeWidth={1.75} />
      </button>
    </div>
  );
}

/** Phone: the sidebar becomes a bar of five tabs at the bottom. */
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
    <nav className="mobile-nav">
      {tabs.map((t) => (
        <button key={t.label} className={`mn-tab ${t.active ? "on" : ""}`} onClick={() => (t.run ? t.run() : t.route && nav(t.route))}>
          {t.active && <Glide id="mobile-nav" />}
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
