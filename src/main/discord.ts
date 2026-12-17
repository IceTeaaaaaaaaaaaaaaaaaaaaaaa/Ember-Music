// Discord Rich Presence over Discord's local IPC socket, without extra dependencies.
// Needs a Discord application id (discord.com/developers → New Application), set in Settings.
import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";

export interface Activity {
  title: string;
  artist: string;
  album?: string;
  art?: string;
  url: string;
  /** ms since epoch when the song started / will end; absent while paused. */
  start?: number;
  end?: number;
  paused: boolean;
}

function pipePath(i: number) {
  if (process.platform === "win32") return `\\\\?\\pipe\\discord-ipc-${i}`;
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || "/tmp";
  return path.join(base.replace(/\/$/, ""), `discord-ipc-${i}`);
}

export class DiscordPresence {
  private sock: net.Socket | null = null;
  private ready = false;
  private clientId = "";
  private enabled = false;
  private retry: NodeJS.Timeout | null = null;
  private last: Activity | null = null;
  status: "off" | "connecting" | "connected" | "no-discord" | "no-id" = "off";

  constructor(private readonly onStatus: (s: DiscordPresence["status"]) => void) {}

  configure(enabled: boolean, clientId: string) {
    const changed = clientId !== this.clientId || enabled !== this.enabled;
    this.enabled = enabled;
    this.clientId = clientId.trim();
    if (!changed) return;
    this.disconnect();
    if (!enabled) return this.set("off");
    if (!/^\d{15,22}$/.test(this.clientId)) return this.set("no-id");
    void this.connect();
  }

  private set(s: DiscordPresence["status"]) {
    this.status = s;
    this.onStatus(s);
  }

  private disconnect() {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.ready = false;
    this.sock?.destroy();
    this.sock = null;
  }

  private async connect(i = 0): Promise<void> {
    if (!this.enabled) return;
    this.set("connecting");
    const sock = net.createConnection(pipePath(i));
    let buf = Buffer.alloc(0);
    sock.once("connect", () => {
      this.sock = sock;
      this.write(0, { v: 1, client_id: this.clientId });
    });
    sock.on("data", (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const op = buf.readInt32LE(0);
        const len = buf.readInt32LE(4);
        if (buf.length < 8 + len) break;
        const msg = JSON.parse(buf.subarray(8, 8 + len).toString("utf8") || "{}");
        buf = buf.subarray(8 + len);
        if (op === 1 && msg.evt === "READY") {
          this.ready = true;
          this.set("connected");
          if (this.last) this.update(this.last);
        } else if (op === 2) {
          // Closed by Discord (bad client id, usually).
          this.set("no-id");
          this.disconnect();
        } else if (op === 3) this.write(4, msg);
      }
    });
    sock.on("error", () => {
      sock.destroy();
      if (!this.sock && i < 9) void this.connect(i + 1);
      else this.scheduleRetry();
    });
    sock.on("close", () => {
      if (this.sock === sock) {
        this.sock = null;
        this.ready = false;
        this.scheduleRetry();
      }
    });
  }

  private scheduleRetry() {
    if (!this.enabled || this.retry) return;
    if (this.status !== "no-id") this.set("no-discord");
    this.retry = setTimeout(() => {
      this.retry = null;
      void this.connect();
    }, 20000);
  }

  private write(op: number, payload: unknown) {
    if (!this.sock) return;
    const json = Buffer.from(JSON.stringify(payload), "utf8");
    const head = Buffer.alloc(8);
    head.writeInt32LE(op, 0);
    head.writeInt32LE(json.length, 4);
    this.sock.write(Buffer.concat([head, json]));
  }

  update(a: Activity | null) {
    this.last = a;
    if (!this.ready) return;
    const clip = (s: string) => (s.length > 120 ? s.slice(0, 119) + "…" : s.length < 2 ? s + "  " : s);
    const activity = a
      ? {
          type: 2, // "Listening to"
          details: clip(a.title),
          state: clip(a.paused ? `Paused · ${a.artist}` : a.artist),
          ...(a.start && a.end && !a.paused ? { timestamps: { start: a.start, end: a.end } } : {}),
          assets: {
            large_image: a.art && a.art.startsWith("https://") ? a.art : undefined,
            large_text: a.album ? clip(a.album) : undefined,
          },
          buttons: [{ label: "Listen on YouTube Music", url: a.url }],
          instance: false,
        }
      : undefined;
    this.write(1, { cmd: "SET_ACTIVITY", args: { pid: process.pid, activity }, nonce: crypto.randomUUID() });
  }
}
