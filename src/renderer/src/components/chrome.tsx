// Top strip and sidebar.
import { ChevronLeft, ChevronRight, Clock3, Compass, Disc3, Heart, House, Library, MicVocal, Moon, PanelLeft, PictureInPicture2, Plus, Search, Settings2, Sun, UsersRound, ListMusic } from "lucide-react";
import { appStore, back, forward, nav, openMenu, Route } from "../store";
import { call } from "../api";
import { Art, Logo } from "./bits";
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
        <div className="brand">
          <Logo size={20} />
          <span>Ember Music</span>
        </div>
        <button className="icon-btn" onClick={() => void call("setConfig", { sidebarCollapsed: !collapsed })} aria-label="Toggle sidebar" title="Toggle sidebar">
          <PanelLeft size={17} />
        </button>
        <button className="icon-btn" disabled={!canBack} onClick={back} aria-label="Back" title="Back">
          <ChevronLeft size={18} />
        </button>
        <button className="icon-btn" disabled={!canFwd} onClick={forward} aria-label="Forward" title="Forward">
          <ChevronRight size={18} />
        </button>
      </div>
      <button className="search-pill" onClick={() => appStore.set({ palette: true, paletteQuery: "" })}>
        <Search size={15} />
        <span>Search songs, albums, artists</span>
        <kbd>{modKey()} K</kbd>
      </button>
      <div className="tb-right">
        <button className={`icon-btn outline ${panel === "lyrics" ? "on" : ""}`} onClick={() => appStore.set({ panel: panel === "lyrics" ? null : "lyrics" })} aria-label="Lyrics" title="Lyrics">
          <MicVocal size={16} />
        </button>
        <button className="icon-btn outline" onClick={() => void call("mini", true)} aria-label="Mini player" title="Mini player">
          <PictureInPicture2 size={16} />
        </button>
        <button className="icon-btn outline" onClick={setTheme} aria-label="Switch theme" title={light ? "Dark mode" : "Light mode"}>
          {light ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <button className="icon-btn outline" onClick={() => appStore.set({ settings: "account" })} aria-label="Settings" title="Settings">
          <Settings2 size={16} />
        </button>
        {account.signedIn ? (
          <button className="avatar-btn" onClick={() => appStore.set({ settings: "account" })} title={account.name}>
            <Art src={account.photo} size={26} round />
          </button>
        ) : (
          <button className="btn ghost sm connect" onClick={() => void signIn()}>
            Sign in
          </button>
        )}
      </div>
    </div>
  );
}

function NavRow({ icon, label, route, active, count, color }: { icon: React.ReactNode; label: string; route: Route; active: boolean; count?: number; color?: string }) {
  return (
    <button className={`nav-row ${active ? "active" : ""}`} onClick={() => nav(route)} style={color ? ({ "--ic": color } as React.CSSProperties) : undefined}>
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
        <NavRow icon={<House size={17} />} label="Home" route={{ name: "home" }} active={r.name === "home"} />
        <NavRow icon={<Compass size={17} />} label="Explore" route={{ name: "explore" }} active={r.name === "explore"} />
        <div className="side-label">Your music</div>
        <NavRow icon={<Heart size={17} />} label="Liked songs" route={{ name: "liked" }} active={r.name === "liked"} count={signedIn && liked ? liked : undefined} color="#ff453a" />
        <NavRow icon={<ListMusic size={17} />} label="Playlists" route={{ name: "library", tab: "playlists" }} active={is("library", "playlists")} color="#ff9f0a" />
        <NavRow icon={<Disc3 size={17} />} label="Albums" route={{ name: "library", tab: "albums" }} active={is("library", "albums")} color="#bf5af2" />
        <NavRow icon={<UsersRound size={17} />} label="Artists" route={{ name: "library", tab: "artists" }} active={is("library", "artists")} color="#0a84ff" />
        <NavRow icon={<Clock3 size={17} />} label="History" route={{ name: "history" }} active={r.name === "history"} color="#30d158" />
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
              <Art src={p.thumb} size={24} />
              <span className="nav-label">{p.title}</span>
            </button>
          ))
        )}
      </div>
      <button className="side-foot" onClick={() => nav({ name: "library" })}>
        <Library size={15} /> Library
      </button>
    </nav>
  );
}
