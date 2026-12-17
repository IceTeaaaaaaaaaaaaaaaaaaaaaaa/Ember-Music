// Local listening history for the Stats page, in <userData>/stats.json. Nothing leaves the computer.
import { app } from "electron";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import type { Track } from "../core/types.js";
import { addPlay, summarize, type Play, type StatsSummary } from "../core/stats.js";
export { summarize, type StatsSummary };

export class Stats {
  private plays: Play[] = [];
  private pending: NodeJS.Timeout | null = null;
  private readonly file = path.join(app.getPath("userData"), "stats.json");

  constructor() {
    try {
      const raw = JSON.parse(readFileSync(this.file, "utf8"));
      if (Array.isArray(raw.plays)) this.plays = raw.plays;
    } catch {
      /* first run */
    }
  }

  add(t: Track, secs: number, session: number) {
    addPlay(this.plays, t, secs, session);
    this.save();
  }

  clear() {
    this.plays = [];
    this.save(true);
  }

  private save(now = false) {
    const write = () => {
      this.pending = null;
      const tmp = this.file + ".tmp";
      writeFileSync(tmp, JSON.stringify({ plays: this.plays }));
      renameSync(tmp, this.file);
    };
    if (now) return write();
    if (!this.pending) this.pending = setTimeout(write, 15000);
  }

  flush() {
    if (this.pending) {
      clearTimeout(this.pending);
      this.save(true);
    }
  }

  summary(days = 30): StatsSummary {
    return summarize(this.plays, days, Date.now());
  }
}
