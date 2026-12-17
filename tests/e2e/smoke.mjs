// Drives the built app end to end against live YouTube Music (signed out), muted, in a throwaway profile.
// usage: node tests/e2e/smoke.mjs <scratch dir>
import { _electron as electron } from "playwright";
import path from "node:path";
import fs from "node:fs";
import { appWindow } from "./appwin.mjs";

const dir = path.resolve(process.argv[2] ?? ".e2e");
fs.mkdirSync(dir, { recursive: true });
const shots = path.join(dir, "shots");
fs.mkdirSync(shots, { recursive: true });
const results = [];
const check = (name, ok, extra = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const app = await electron.launch({
  args: ["."],
  env: { ...process.env, EMBER_MUSIC_DATA: path.join(dir, "profile"), EMBER_MUSIC_MUTE: "1" },
});
const win = await appWindow(app);
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
const shot = (n) => win.screenshot({ path: path.join(shots, n + ".png") });
const errors = [];
win.on("pageerror", (e) => errors.push(String(e)));
win.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));

try {
  await win.waitForSelector(".shelf", { timeout: 45000 });
  const shelves = await win.locator(".shelf").count();
  check("home shelves load", shelves > 1, `${shelves} shelves`);
  await sleep(1500);
  await shot("01-home");

  // Search via the palette
  await win.keyboard.press("Control+K");
  await win.waitForSelector(".palette input");
  await win.keyboard.type("daft punk get lucky");
  await win.waitForSelector(".pal-row .art", { timeout: 20000 });
  await sleep(600);
  await shot("02-palette");
  await win.keyboard.press("Escape");
  await sleep(500);
  await win.keyboard.press("Control+K");
  await win.keyboard.type("daft punk");
  await sleep(300);
  await win.keyboard.press("Enter"); // first row: "Search for …"
  await win.waitForSelector(".top-result, .shelf", { timeout: 20000 });
  await sleep(1500);
  check("search page", (await win.locator(".track-row").count()) > 2);
  await shot("03-search");

  // Play the top result and wait for real playback.
  await win.locator(".top-card .btn.primary").click();
  let playing = false;
  for (let i = 0; i < 90 && !playing; i++) {
    await sleep(500);
    const s = await win.evaluate(() => window.ember.call("state"));
    playing = s.playing && (s.position > 1 || s.ad); // signed-out playback may start with an ad
  }
  check("song plays", playing);
  const st = await win.evaluate(() => window.ember.call("state"));
  check("radio queued after song", st.queue.length > 5, `${st.queue.length} in queue`);
  await sleep(800);
  await shot("04-playing");

  // Open an album from search
  await win.evaluate(() => window.ember.call("search", "random access memories", "albums")).then(async (p) => {
    const id = p.shelves.flatMap((s) => s.items).find((i) => i.kind === "album")?.id;
    check("album search", !!id);
  });
  await win.locator(".pill-tab", { hasText: "Albums" }).click();
  await win.waitForSelector(".card, .item-row", { timeout: 20000 });
  await sleep(800);
  await win.locator(".card, .item-row").first().click();
  await win.waitForSelector(".hero", { timeout: 20000 });
  await sleep(1200);
  check("album page", (await win.locator(".track-row").count()) > 0);
  await shot("05-album");

  // Artist page
  const artistLink = win.locator(".hero-artists .link").first();
  if (await artistLink.count()) {
    await artistLink.click();
    await win.waitForSelector(".artist-hero", { timeout: 20000 });
    await sleep(1500);
    check("artist page", (await win.locator(".shelf").count()) > 1);
    await shot("06-artist");
  }

  // Queue panel + lyrics panel
  await win.locator(".pb-right .icon-btn[aria-label='Up next']").click();
  await sleep(700);
  await shot("07-queue");
  await win.locator(".sp-tabs .pill-tab", { hasText: "Lyrics" }).click();
  await sleep(4000);
  check("lyrics panel", (await win.locator(".side-panel .ll, .side-panel .lyrics pre").count()) > 0);
  await shot("08-lyrics-panel");

  // Now playing
  await win.keyboard.press("Escape");
  await win.locator(".pb-art").click();
  await win.waitForSelector(".np .deck", { timeout: 5000 });
  await sleep(3500);
  check("now playing", true);
  await shot("09-now-playing");
  await win.locator(".np-tabs .pill-tab", { hasText: "Karaoke" }).click();
  await sleep(4000);
  check("karaoke", (await win.locator(".k-line").count()) > 0);
  await shot("10-karaoke");
  await win.keyboard.press("Escape");
  await win.keyboard.press("Escape");

  // Light mode + settings
  await win.evaluate(() => window.ember.call("setConfig", { appearance: { theme: "light", accent: "orange", artGlow: true } }));
  await sleep(900);
  await shot("11-light");
  await win.keyboard.press("Control+,");
  await sleep(600);
  await win.locator(".set-nav .nav-row", { hasText: "Integrations" }).click();
  await sleep(600);
  await shot("12-settings");
  await win.keyboard.press("Escape");
  await win.evaluate(() => window.ember.call("setConfig", { appearance: { theme: "dark", accent: "orange", artGlow: true } }));

  // Context menu
  await win.locator(".track-row").first().click({ button: "right" });
  await sleep(400);
  check("context menu", (await win.locator(".menu-item").count()) > 4);
  await shot("13-menu");
  await win.keyboard.press("Escape");

  // Transport via IPC
  const before = (await win.evaluate(() => window.ember.call("state"))).index;
  await win.evaluate(() => window.ember.call("next"));
  await sleep(4000);
  const after = await win.evaluate(() => window.ember.call("state"));
  check("next track", after.index === before + 1 && after.playing);
  await win.evaluate(() => window.ember.call("pause"));
  await sleep(800);
  check("pause", !(await win.evaluate(() => window.ember.call("state"))).playing);

  // MCP health
  const info = await win.evaluate(() => window.ember.call("mcpInfo"));
  check("mcp server running", info.running, info.url ? "ok" : info.error);
  if (info.running) {
    const r = await fetch(info.url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "now_playing", arguments: {} } }),
    });
    const j = await r.json();
    check("mcp now_playing", JSON.stringify(j).includes("song"));
  }

  // Mini player
  await win.evaluate(() => window.ember.call("mini", true));
  await sleep(1500);
  const mini = await appWindow(app, "mini");
  await mini.waitForSelector(".mini-card");
  await sleep(1200);
  await mini.screenshot({ path: path.join(shots, "14-mini.png") });
  check("mini player", true);
  await mini.evaluate(() => window.ember.call("mini", false)).catch(() => {}); // closes this page
} catch (e) {
  check("run", false, String(e).split("\n")[0]);
  await shot("zz-failure").catch(() => {});
}
check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed. Screenshots: ${shots}`);
process.exit(failed ? 1 : 0);
