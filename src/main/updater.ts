// Auto-update from GitHub Releases.
// Windows/Linux: download in the background, then "Restart to update".
// macOS: unsigned builds can't self-install, so we only detect the new version and open its download page.
import { app, shell } from "electron";
import electronUpdater from "electron-updater";

const { autoUpdater } = electronUpdater;

export type UpdateState =
  | { state: "idle" | "checking" | "none" | "unsupported" }
  | { state: "available"; version: string; manual: boolean; url: string }
  | { state: "downloading"; version: string; percent: number }
  | { state: "ready"; version: string }
  | { state: "error"; error: string };

const RECHECK_MS = 4 * 60 * 60 * 1000;

export class Updater {
  status: UpdateState = { state: "idle" };
  private timer: NodeJS.Timeout | null = null;
  private readonly manual = process.platform === "darwin";

  constructor(
    private readonly onStatus: (s: UpdateState) => void,
    private readonly releasesUrl: string,
  ) {
    // Unpacked dev runs have no app-update.yml; EMBER_MUSIC_UPDATE_CONFIG lets tests point at a local feed.
    if (process.env.EMBER_MUSIC_UPDATE_CONFIG) {
      autoUpdater.updateConfigPath = process.env.EMBER_MUSIC_UPDATE_CONFIG;
      autoUpdater.forceDevUpdateConfig = true;
    }
    autoUpdater.autoDownload = !this.manual;
    // A test feed never installs on quit, so trying updates can't change the real install.
    autoUpdater.autoInstallOnAppQuit = !process.env.EMBER_MUSIC_UPDATE_CONFIG;
    autoUpdater.logger = null;
    autoUpdater.on("checking-for-update", () => this.set({ state: "checking" }));
    autoUpdater.on("update-not-available", () => this.set({ state: "none" }));
    autoUpdater.on("update-available", (info) =>
      this.set(this.manual ? { state: "available", version: info.version, manual: true, url: this.releasesUrl } : { state: "downloading", version: info.version, percent: 0 }),
    );
    autoUpdater.on("download-progress", (p) => {
      if (this.status.state === "downloading") this.set({ ...this.status, percent: Math.round(p.percent) });
    });
    autoUpdater.on("update-downloaded", (info) => this.set({ state: "ready", version: info.version }));
    autoUpdater.on("error", (e) => this.set({ state: "error", error: e?.message?.split("\n")[0] ?? String(e) }));
  }

  get supported() {
    return app.isPackaged || !!process.env.EMBER_MUSIC_UPDATE_CONFIG;
  }

  private set(s: UpdateState) {
    this.status = s;
    this.onStatus(s);
  }

  async check() {
    if (!this.supported) return this.set({ state: "unsupported" });
    if (this.status.state === "downloading" || this.status.state === "ready") return;
    try {
      await autoUpdater.checkForUpdates();
    } catch (e) {
      this.set({ state: "error", error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
    }
  }

  /** Check shortly after launch, then every few hours, while `enabled` says so. */
  schedule(enabled: () => boolean) {
    if (this.timer) clearInterval(this.timer);
    const tick = () => enabled() && void this.check();
    setTimeout(tick, 8000);
    this.timer = setInterval(tick, RECHECK_MS);
  }

  install() {
    if (this.status.state === "ready") autoUpdater.quitAndInstall(false, true);
    else if (this.status.state === "available") void shell.openExternal(this.status.url);
  }
}
