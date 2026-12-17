// Renders resources/icon.png (512px): a record on the dark app tile with the Ember flame as its label.
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const S = 512;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" style="display:block" viewBox="0 0 1024 1024">
<defs>
 <radialGradient id="bg" cx="30%" cy="20%" r="95%"><stop offset="0" stop-color="#2c2a2a"/><stop offset="1" stop-color="#121213"/></radialGradient>
 <radialGradient id="glow" cx="50%" cy="56%" r="50%"><stop offset="0" stop-color="#ff9f0a" stop-opacity=".35"/><stop offset="1" stop-color="#ff9f0a" stop-opacity="0"/></radialGradient>
 <radialGradient id="disc" cx="50%" cy="50%" r="50%"><stop offset=".3" stop-color="#1d1d20"/><stop offset="1" stop-color="#0b0b0c"/></radialGradient>
 <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset=".25" stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
 <radialGradient id="label" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#ffb340"/><stop offset="1" stop-color="#f07800"/></radialGradient>
</defs>
<rect x="56" y="56" width="912" height="912" rx="204" fill="url(#bg)"/>
<rect x="56.5" y="56.5" width="911" height="911" rx="203.5" fill="none" stroke="#fff" stroke-opacity=".08"/>
<circle cx="512" cy="540" r="400" fill="url(#glow)"/>
<circle cx="512" cy="530" r="330" fill="url(#disc)"/>
${Array.from({ length: 22 }, (_, i) => `<circle cx="512" cy="530" r="${150 + i * 8}" fill="none" stroke="#fff" stroke-opacity="${i % 3 ? 0.035 : 0.06}" stroke-width="1.5"/>`).join("")}
<circle cx="512" cy="530" r="330" fill="url(#sheen)"/>
<circle cx="512" cy="530" r="128" fill="url(#label)"/>
<g transform="translate(512 528) scale(9.2) translate(-12 -12)">
 <path d="M12 2.2c.5 3.1-1.3 4.9-3 6.7C7.3 10.6 6 12.4 6 14.9 6 18.4 8.7 21 12 21s6-2.6 6-6.1c0-2.4-1.1-4.2-2.4-5.6-.2 1.6-.9 2.8-2.1 3.4.5-3.9-.6-7.4-1.5-9.5Z" fill="#1c1000"/>
 <path d="M12 21c-1.9 0-3.3-1.4-3.3-3.3 0-1.6 1-2.6 2-3.6.6-.6 1.1-1.3 1.3-2.2 1.6 1.2 3.3 3 3.3 5.8 0 1.9-1.4 3.3-3.3 3.3Z" fill="#ffd60a"/>
</g>
</svg>`;
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: S, height: S, show: false, frame: false, transparent: true, backgroundColor: "#00000000", useContentSize: true, webPreferences: { offscreen: true } });
  await w.loadURL("data:text/html," + encodeURIComponent(`<html><head><style>html,body{margin:0;background:transparent;overflow:hidden}</style></head><body>${svg}</body></html>`));
  await new Promise((r) => setTimeout(r, 400));
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: S, height: S });
  fs.writeFileSync(path.join(__dirname, "../resources/icon.png"), img.resize({ width: 512, height: 512 }).toPNG());
  app.quit();
});
