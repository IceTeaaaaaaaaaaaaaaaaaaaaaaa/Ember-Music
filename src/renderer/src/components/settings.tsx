// Settings window: account, playback, appearance, integrations, updates.
import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleUserRound, Copy, Download, Palette, Plug, SlidersHorizontal, X, RefreshCw, Moon, Sun, Monitor, Plus, SlidersVertical, Keyboard } from "lucide-react";
import { call } from "../api";
import { appStore, toast, PublicConfig } from "../store";
import { ACCENTS, accentColor, isLight } from "../lib/theme";
import { signIn, refreshLibrary } from "../actions";
import { EQ_BANDS, EQ_PRESETS } from "../lib/features";
import { modKey } from "../lib/hooks";
import { Art, Glide, Switch, spring, Logo, GLOW_LEVELS, SceneCanvas } from "./bits";
import { SCENES, seasonFor } from "../lib/scenes";

const TABS = [
  { id: "account", label: "Account", icon: <CircleUserRound size={20} strokeWidth={1.6} /> },
  { id: "playback", label: "Playback", icon: <SlidersHorizontal size={20} strokeWidth={1.6} /> },
  { id: "sound", label: "Sound", icon: <SlidersVertical size={20} strokeWidth={1.6} /> },
  { id: "appearance", label: "Appearance", icon: <Palette size={20} strokeWidth={1.6} /> },
  { id: "integrations", label: "Integrations", icon: <Plug size={20} strokeWidth={1.6} /> },
  { id: "updates", label: "Updates", icon: <Download size={20} strokeWidth={1.6} /> },
  { id: "shortcuts", label: "Shortcuts", icon: <Keyboard size={20} strokeWidth={1.6} /> },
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
  const gid = useId();
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? "on" : ""} onClick={() => onChange(o.id)}>
          {value === o.id && <Glide id={"seg" + gid} />}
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
      <motion.div className="settings-win" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={spring} onMouseDown={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <button className="icon-btn settings-close" onClick={close} aria-label="Close settings" title="Close (Esc)">
            <X size={16} />
          </button>
          <h3>{TABS.find((t) => t.id === tab)?.label ?? "Settings"}</h3>
          <div className="settings-tabs">
            {TABS.map((t) => (
              <button key={t.id} className={`settings-tab ${tab === t.id ? "on" : ""}`} onClick={() => appStore.set({ settings: t.id })}>
                {tab === t.id && <Glide id="set-tab" />}
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>
        <section className="sheet-body">
          {tab === "account" && <AccountTab />}
          {tab === "playback" && <PlaybackTab cfg={cfg} />}
          {tab === "sound" && <SoundTab cfg={cfg} />}
          {tab === "appearance" && <AppearanceTab cfg={cfg} />}
          {tab === "shortcuts" && <ShortcutsTab />}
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
    <div className="set-card">
      <Row title="Autoplay" text="When the queue ends, keep playing songs similar to the last one.">
        <Switch on={autoplay} onChange={(v) => (set({ autoplay: v }), void call("autoplay", v))} />
      </Row>
      <Row title="Media keys" text="Play/pause, next and previous keys on your keyboard or headset control Ember.">
        <Switch on={cfg.mediaKeys} onChange={(v) => set({ mediaKeys: v })} />
      </Row>
      <Row title="Keep playing when the window is closed" text="Closing the window hides Ember in the tray. Quit from the tray icon.">
        <Switch on={cfg.trayOnClose} onChange={(v) => set({ trayOnClose: v })} />
      </Row>
      <Row title="Song notifications" text="Show the new song in a Windows notification while Ember is in the background.">
        <Switch on={cfg.notifications} onChange={(v) => set({ notifications: v })} />
      </Row>
      <Row title="Start with Windows" text="Open Ember Music in the tray when you sign in to Windows (installed app only).">
        <Switch on={cfg.openAtLogin} onChange={(v) => set({ openAtLogin: v })} />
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
    </div>
  );
}

function AppearanceTab({ cfg }: { cfg: PublicConfig }) {
  const a = cfg.appearance;
  const light = isLight(a.theme);
  const custom = a.accent.startsWith("#");
  const themes: ["dark" | "light" | "system", string, React.ReactNode][] = [
    ["dark", "Dark", <Moon key="m" size={14} />],
    ["light", "Light", <Sun key="s" size={14} />],
    ["system", "Auto", <Monitor key="a" size={14} />],
  ];
  return (
    <>
      <div className="set-card">
        <h5>Theme</h5>
        <div className="theme-cards">
          {themes.map(([id, label, icon]) => (
            <button key={id} className={`theme-card ${a.theme === id ? "on" : ""}`} onClick={() => set({ appearance: { ...a, theme: id } })}>
              <span className={`theme-preview ${id}`}>
                <i />
                <i />
                <b style={{ background: accentColor(a.accent, id === "light") }} />
              </span>
              <span className="theme-label">
                {icon}
                {label}
              </span>
            </button>
          ))}
        </div>
        <p style={{ margin: "10px 0 0" }}>Auto follows Windows' light or dark setting.</p>
      </div>
      <div className="set-card">
        <h5>Accent color</h5>
        <div className="swatches">
          {ACCENTS.map((c) => (
            <button key={c.id} className={`swatch ${a.accent === c.id ? "on" : ""}`} style={{ background: light ? c.light : c.dark }} title={c.name} aria-label={c.name} onClick={() => set({ appearance: { ...a, accent: c.id } })} />
          ))}
          <label className={`swatch custom ${custom ? "on" : ""}`} title="Custom color" style={custom ? { background: a.accent } : undefined}>
            {!custom && <Plus size={14} />}
            <input type="color" value={custom ? a.accent : accentColor(a.accent, light)} onChange={(e) => set({ appearance: { ...a, accent: e.target.value } })} />
          </label>
        </div>
        <p style={{ margin: "10px 0 0" }}>Used for buttons, selection, icons and the background glow.</p>
      </div>
      <ScenePicker cfg={cfg} />
      <div className="set-card">
        <Row title="Colors follow the theme" text="Themes like Winter or Synthwave recolor buttons, highlights and the glass. Turn off to keep your accent color.">
          <Switch on={a.themeColors !== false} onChange={(v) => set({ appearance: { ...a, themeColors: v } })} />
        </Row>
        <Row title="Glow strength" text="How bright the colored light behind the glass is.">
          <Seg value={a.glow ?? "strong"} options={GLOW_LEVELS.map((g) => ({ id: g.id, label: g.label }))} onChange={(v) => set({ appearance: { ...a, glow: v } })} />
        </Row>
        <Row title="Glow follows the album" text="Tint the light with the colors of the song's artwork. Seasonal themes keep their own colors.">
          <Switch on={a.artGlow} onChange={(v) => set({ appearance: { ...a, artGlow: v } })} />
        </Row>
      </div>
    </>
  );
}

function ScenePicker({ cfg }: { cfg: PublicConfig }) {
  const a = cfg.appearance;
  const cur = a.scene ?? "auto";
  const now = seasonFor();
  const [hover, setHover] = useState<string | null>(null);
  const info = SCENES.find((s) => s.id === (hover ?? cur)) ?? SCENES[0];
  return (
    <div className="set-card">
      <h5>Background</h5>
      <div className="scene-grid">
        {SCENES.map((s) => {
          const shown = s.id === "auto" ? now : s.id;
          const g = SCENES.find((x) => x.id === shown)?.glow;
          return (
            <button key={s.id} className={`scene-tile ${cur === s.id ? "on" : ""}`} onClick={() => set({ appearance: { ...a, scene: s.id } })} aria-pressed={cur === s.id} onPointerEnter={() => setHover(s.id)} onPointerLeave={() => setHover(null)}>
              <span className="scene-prev" style={(g ? { "--g1": g[0], "--g2": g[1] } : {}) as React.CSSProperties}>
                {shown !== "glow" && <SceneCanvas id={shown} className="scene-mini" page={s.id} zoom={0.3} maxFps={30} live={hover === s.id || cur === s.id} />}
              </span>
              <span className="scene-name">
                {s.name}
                {s.id === "auto" && <em>{SCENES.find((x) => x.id === now)?.name}</em>}
              </span>
            </button>
          );
        })}
      </div>
      <p style={{ margin: "10px 0 0" }}>{info.text}</p>
    </div>
  );
}

function SoundTab({ cfg }: { cfg: PublicConfig }) {
  const eq = cfg.eq;
  const setEq = (preset: string, gains: number[]) => set({ eq: { preset, gains } });
  return (
    <>
      <div className="set-card">
        <h5>Equalizer</h5>
        <p>Shape the sound with a preset, or drag the bands. Applies to everything Ember plays.</p>
        <div className="seg-pills eq-presets">
          {EQ_PRESETS.map((p) => (
            <button key={p.id} className={`pill-tab ${eq.preset === p.id ? "on" : ""}`} onClick={() => setEq(p.id, p.gains)}>
              {eq.preset === p.id && <Glide id="eq-preset" />}
              {p.name}
            </button>
          ))}
          {eq.preset === "custom" && (
            <button className="pill-tab on">
              <Glide id="eq-preset" />
              Custom
            </button>
          )}
        </div>
        <div className="eq">
          {EQ_BANDS.map((band, i) => {
            const g = eq.gains[i] ?? 0;
            return (
              <label key={band} className="eq-band">
                <span className="eq-db">{g > 0 ? "+" + g : g} dB</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={g}
                  aria-label={`${band} Hz`}
                  style={{ ["--v" as string]: `${((g + 12) / 24) * 100}%` }}
                  onChange={(e) => {
                    const gains = [...eq.gains];
                    gains[i] = Number(e.target.value);
                    const match = EQ_PRESETS.find((p) => p.gains.every((x, j) => x === gains[j]));
                    setEq(match ? match.id : "custom", gains);
                  }}
                />
                <span className="eq-hz">{band}</span>
              </label>
            );
          })}
        </div>
      </div>
    </>
  );
}

function ShortcutsTab() {
  const m = modKey();
  const rows: [string, string][] = [
    ["Space", "Play / pause"],
    [`${m} →  /  ${m} ←`, "Next / previous song"],
    ["→  /  ←", "Skip 10 seconds forward / back"],
    [`${m} ↑  /  ${m} ↓`, "Volume up / down"],
    [`${m} L`, "Like the current song"],
    [`${m} K  or  ${m} F`, "Search and commands"],
    [`${m} ⇧ N`, "Now Playing"],
    [`${m} ⇧ M`, "Mini player"],
    [`${m} ,`, "Settings"],
    ["Alt ←  /  Alt →", "Back / forward"],
    ["Esc", "Close the current view"],
    ["Media keys", "Play, pause, next and previous, even in the background"],
  ];
  return (
    <div className="set-card keys">
      {rows.map(([k, what]) => (
        <div className="key-row" key={k}>
          <span>{what}</span>
          <kbd>{k}</kbd>
        </div>
      ))}
    </div>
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
      <div className="set-card">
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
      <div className="set-card">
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
