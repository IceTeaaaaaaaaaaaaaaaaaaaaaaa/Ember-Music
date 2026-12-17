import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: { getPath: () => "." } }));
const { summarize } = await import("../src/main/stats");

const now = new Date("2026-12-17T18:00:00").getTime();
const play = (id: string, artist: string, secs: number, hoursAgo: number, session = Math.random()) => ({ id, title: id.toUpperCase(), artists: [{ name: artist, id: "UC" + artist }], thumb: "", at: now - hoursAgo * 3600000, secs, session });

describe("stats summary", () => {
  const plays = [play("a", "Daft", 200, 1), play("a", "Daft", 180, 30), play("b", "Daft", 20, 2), play("c", "Muse", 240, 3), play("d", "Old", 300, 24 * 40)];

  it("counts plays after 30 seconds and totals minutes in range", () => {
    const s = summarize(plays, 30, now);
    expect(s.plays).toBe(3);
    expect(s.minutes).toBe(Math.round((200 + 180 + 20 + 240) / 60));
    expect(s.topSongs[0].id).toBe("a");
    expect(s.topSongs[0].plays).toBe(2);
    expect(s.topArtists[0].name).toBe("Daft");
  });

  it("all time includes old plays; 14 daily buckets", () => {
    const s = summarize(plays, 0, now);
    expect(s.plays).toBe(4);
    expect(s.daily).toHaveLength(14);
    expect(s.daily[13].minutes).toBe(Math.round((200 + 20 + 240) / 60));
    expect(s.hours.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});
