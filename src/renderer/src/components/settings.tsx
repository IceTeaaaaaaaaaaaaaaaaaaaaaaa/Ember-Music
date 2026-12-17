// Settings window: account, playback, appearance, integrations, updates.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleUserRound, Copy, Download, Palette, Plug, SlidersHorizontal, X, Check, RefreshCw } from "lucide-react";
import { call } from "../api";
import { appStore, toast, PublicConfig } from "../store";
import { ACCENTS, accentColor } from "../lib/theme";
import { signIn, refreshLibrary } from "../actions";
import { Art, Switch, spring, Logo } from "./bits";

const TABS = [
  { id: "account", label: "Account", icon: <CircleUserRound size={16} /> },
  { id: "playback", label: "Playback", icon: <SlidersHorizontal size={16} /> },
  { id: "appearance", label: "Appearance", icon: <Palette size={16} /> },
  { id: "integrations", label: "Integrations", icon: <Plug size={16} /> },
  { id: "updates", label: "Updates", icon: <Download size={16} /> },
];

const set = (patch: Partial<PublicConfig>) => void call("setConfig", patch);

function Row({ title, text, children }: { title: string; text?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-text">
        <div className="set-title">{title}</div>
        {text && <div className="set-sub">{text}</div>}
      </div>
      <div className="set-ctl">{children}</div>
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? "on" : ""} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Settings() {
  const tab = appStore.use((s) => s.settings);
  return <AnimatePresence>{tab && <SettingsBody tab={tab} />}</AnimatePresence>;
}

function SettingsBody({ tab }: { tab: string }) {
  const cfg = appStore.use((s) => s.config);
  const close = () => appStore.set({ settings: false });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  if (!cfg) return null;
  return (
    <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={close}>
      <motion.div className="settings modal-glass" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring} onMouseDown={(e) => e.stopPropagation()}>
        <aside className="set-nav">
          <h2>Settings</h2>
          {TABS.map((t) => (
            <button key={t.id} className={`nav-row ${tab === t.id ? "active" : ""}`} onClick={() => appStore.set({ settings: t.id })}>
              <span className="nav-ic">{t.icon}</span>
              <span className="nav-label">{t.label}</span>
            </button>
          ))}
        </aside>
        <section className="set-body">
          <button className="icon-btn set-close" onClick={close} aria-label="Close settings">
            <X size={17} />
          </button>
          {tab === "account" && <AccountTab />}
          {tab === "playback" && <PlaybackTab cfg={cfg} />}
          {tab === "appearance" && <AppearanceTab cfg={cfg} />}
          {tab === "integrations" && <IntegrationsTab cfg={cfg} />}
          {tab === "updates" && <UpdatesTab cfg={cfg} />}
        </section>
      </motion.div>
    </motion.div>
  );
}

function AccountTab() {
  const a = appStore.use((s) => s.account);
  return (
    <>
      <h3>Account</h3>
      <div className="account-card">
        {a.signedIn ? <Art src={a.photo} size={54} round /> : <div className="acc-logo"><Logo size={30} /></div>}
        <div className="acc-meta">
          <strong>{a.signedIn ? a.name : "Not connected"}</strong>
          <span>{a.signedIn ? a.handle || "YouTube Music" : "Sign in once; Ember stays connected after that."}</span>
        </div>
        {a.signedIn ? (
          <button
            className="btn ghost"
            onClick={async () => {
              const acc = await call("signOut");
              appStore.set({ account: acc, liked: new Set(), playlists: [] });
              toast("Signed out of YouTube Music");
            }}
          >
            Sign out
          </button>
        ) : (
          <button className="btn primary" onClick={() => void signIn()}>
            Sign in
          </button>
        )}
      </div>
      <p className="set-note">Ember plays through YouTube Music's own web player in the background, so your listening counts toward your YouTube Music history and recommendations. Your Google password is typed into Google's page and never seen by Ember.</p>
      {a.signedIn && (
        <button className="btn ghost sm" onClick={() => void refreshLibrary().then(() => (appStore.set((s) => ({ refreshKey: s.refreshKey + 1 })), toast("Library refreshed")))}>
          <RefreshCw size={14} /> Refresh library
        </button>
      )}
    </>
  );
}

function PlaybackTab({ cfg }: { cfg: PublicConfig }) {
  const autoplay = appStore.use(() => cfg.autoplay);
  return (
    <>
      <h3>Playback</h3>
      <Row title="Autoplay" text="When the queue ends, keep playing songs similar to the last one.">
        <Switch on={autoplay} onChange={(v) => (set({ autoplay: v }), void call("autoplay", v))} />
      </Row>
      <Row title="Media keys" text="Play/pause, next and previous keys on your keyboard or headset control Ember.">
        <Switch on={cfg.mediaKeys} onChange={(v) => set({ mediaKeys: v })} />
      </Row>
      <Row title="Keep playing when the window is closed" text="Closing the window hides Ember in the tray. Quit from the tray icon.">
        <Switch on={cfg.trayOnClose} onChange={(v) => set({ trayOnClose: v })} />
      </Row>
      <Row title="Karaoke text size">
        <Seg
          value={String(cfg.karaoke.fontScale)}
          options={[
            { id: "0.85", label: "Small" },
            { id: "1", label: "Medium" },
            { id: "1.2", label: "Large" },
          ]}
          onChange={(v) => set({ karaoke: { ...cfg.karaoke, fontScale: Number(v) } })}
        />
      </Row>
    </>
  );
}

function AppearanceTab({ cfg }: { cfg: PublicConfig }) {
  const a = cfg.appearance;
  const [custom, setCustom] = useState(a.accent.startsWith("#") ? a.accent : "#ff9f0a");
  return (
    <>
      <h3>Appearance</h3>
      <Row title="Theme">
        <Seg
          value={a.theme}
          options={[
            { id: "dark", label: "Dark" },
            { id: "light", label: "Light" },
            { id: "system", label: "Auto" },
          ]}
          onChange={(v) => set({ appearance: { ...a, theme: v } })}
        />
      </Row>
      <Row title="Accent color">
        <div className="swatches">
          {ACCENTS.map((c) => (
            <button key={c.id} className={`swatch ${a.accent === c.id ? "on" : ""}`} style={{ background: c.dark }} title={c.name} aria-label={c.name} onClick={() => set({ appearance: { ...a, accent: c.id } })}>
              {a.accent === c.id && <Check size={13} />}
            </button>
          ))}
          <label className={`swatch custom ${a.accent.startsWith("#") ? "on" : ""}`} title="Custom color" style={{ background: accentColor(custom, false) }}>
            <input
              type="color"
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value);
                set({ appearance: { ...a, accent: e.target.value } });
              }}
            />
          </label>
        </div>
      </Row>
      <Row title="Glow follows the album" text="Tint the background light with the colors of the song's artwork.">
        <Switch on={a.artGlow} onChange={(v) => set({ appearance: { ...a, artGlow: v } })} />
      </Row>
    </>
  );
}

function CopyField({ value }: { value: string }) {
  return (
    <div className="copy-field">
      <code>{value}</code>
      <button className="icon-btn xs" onClick={() => void call("copy", value).then(() => toast("Copied"))} aria-label="Copy">
        <Copy size={14} />
      </button>
    </div>
  );
}

function IntegrationsTab({ cfg }: { cfg: PublicConfig }) {
  const [mcp, setMcp] = useState<{ running: boolean; url: string; error: string; claudeCommand: string } | null>(null);
  const [discord, setDiscord] = useState("off");
  const [clientId, setClientId] = useState(cfg.discord.clientId);
  useEffect(() => {
    void call("mcpInfo").then(setMcp);
    void call("discordStatus").then(setDiscord);
    const a = window.ember.on("mcp", setMcp);
    const b = window.ember.on("discord", setDiscord);
    return () => (a(), b());
  }, []);
  const dLabel: Record<string, string> = { off: "Off", connecting: "Connecting…", connected: "Showing on your profile", "no-discord": "Discord isn't running", "no-id": "Needs a valid application ID" };
  return (
    <>
      <h3>Integrations</h3>
      <div className="set-group">
        <Row title="Discord status" text={<span className={`status ${discord === "connected" ? "ok" : discord === "off" ? "" : "warn"}`}>{dLabel[discord] ?? discord}</span>}>
          <Switch on={cfg.discord.enabled} onChange={(v) => set({ discord: { ...cfg.discord, enabled: v, clientId } })} />
        </Row>
        {cfg.discord.enabled && (
          <div className="set-indent">
            <p className="set-note">
              Discord needs an application to show "Listening to" status. Create one named <strong>Ember Music</strong> at{" "}
              <a className="link" onClick={() => void call("external", "https://discord.com/developers/applications")}>
                discord.com/developers
              </a>{" "}
              and paste its Application ID here.
            </p>
            <div className="inline-form">
              <input className="input mono" placeholder="Application ID" value={clientId} onChange={(e) => setClientId(e.target.value.replace(/\D/g, ""))} />
              <button className="btn primary sm" onClick={() => set({ discord: { enabled: true, clientId } })}>
                Save
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="set-group">
        <Row title="MCP server" text="Lets Claude and other AI agents search, play, queue and build playlists for you.">
          <Switch on={cfg.mcp.enabled} onChange={(v) => set({ mcp: { ...cfg.mcp, enabled: v } })} />
        </Row>
        {cfg.mcp.enabled && mcp && (
          <div className="set-indent">
            {mcp.running ? (
              <>
                <div className="set-sub">Server address</div>
                <CopyField value={mcp.url} />
                <div className="set-sub">Add it to Claude Code</div>
                <CopyField value={mcp.claudeCommand} />
                <p className="set-note">Works while Ember Music is open (it keeps running in the tray).</p>
              </>
            ) : (
              <p className="status warn">{mcp.error || "Starting…"}</p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function UpdatesTab({ cfg }: { cfg: PublicConfig }) {
  const u = appStore.use((s) => s.update);
  const version = appStore.use((s) => s.version);
  const label: Record<string, string> = {
    idle: "",
    checking: "Checking for updates…",
    none: "You're on the latest version.",
    unsupported: "Updates work in the installed app.",
    available: `Version ${u.version} is available.`,
    downloading: `Downloading ${u.version}… ${u.percent ?? 0}%`,
    ready: `Version ${u.version} is ready. Restart to update.`,
    error: `Couldn't check: ${u.error}`,
  };
  return (
    <>
      <h3>Updates</h3>
      <div className="about">
        <Logo size={40} />
        <div>
          <strong>Ember Music</strong>
          <span className="mono faint">v{version}</span>
        </div>
      </div>
      <Row title="Update automatically" text="Ember checks GitHub for new versions and installs them on restart.">
        <Switch on={cfg.autoUpdate} onChange={(v) => set({ autoUpdate: v })} />
      </Row>
      <div className="update-line">
        <span>{label[u.state] ?? ""}</span>
        {u.state === "ready" || u.state === "available" ? (
          <button className="btn primary sm" onClick={() => void call("installUpdate")}>
            {u.state === "ready" ? "Restart and update" : "Download"}
          </button>
        ) : (
          <button className="btn ghost sm" onClick={() => void call("checkUpdate")} disabled={u.state === "checking" || u.state === "downloading"}>
            Check now
          </button>
        )}
      </div>
    </>
  );
}
