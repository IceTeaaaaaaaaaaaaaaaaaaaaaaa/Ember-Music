// The script Ember installs in the YouTube Music page: innertube API calls, player control, audio graph.
// Shared by the desktop app (Electron) and the Android app (WebView).
/** Runs in the YT Music page (main world). Installs window.__ember with API, player and audio helpers. */
export const HELPER = String.raw`(() => {
  if (window.__ember && window.__ember.ver === 4) return true;
  const prev = window.__ember || {};
  const E = (window.__ember = { ver: 4, eqGains: prev.eqGains, karaoke: prev.karaoke });
  try {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  } catch (e) {}
  E.auth = async () => {
    const m = document.cookie.match(/(?:^|;\s*)(?:__Secure-3PAPISID|SAPISID)=([^;]+)/);
    if (!m) return {};
    const ts = Math.floor(Date.now() / 1000);
    const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(ts + " " + m[1] + " " + location.origin));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    return { authorization: "SAPISIDHASH " + ts + "_" + hex, "x-goog-authuser": "0", "x-origin": location.origin };
  };
  E.api = async (ep, body, qs) => {
    const ctx = JSON.parse(JSON.stringify(ytcfg.get("INNERTUBE_CONTEXT")));
    ctx.client.hl = "en";
    const headers = Object.assign(
      {
        "content-type": "application/json",
        "x-youtube-client-name": String(ytcfg.get("INNERTUBE_CONTEXT_CLIENT_NAME") || 67),
        "x-youtube-client-version": ytcfg.get("INNERTUBE_CLIENT_VERSION"),
        "x-goog-visitor-id": ytcfg.get("VISITOR_DATA") || "",
      },
      await E.auth(),
    );
    const r = await fetch("/youtubei/v1/" + ep + "?prettyPrint=false" + (qs || ""), { method: "POST", headers, credentials: "include", body: JSON.stringify(Object.assign({ context: ctx }, body)) });
    const t = await r.text();
    if (!r.ok) throw new Error("YouTube Music answered " + r.status + ": " + t.slice(0, 160));
    return t;
  };
  E.p = () => document.getElementById("movie_player");
  E.v = () => document.querySelector("video");
  // Web Audio graph: analyser for the visuals, and a center-channel canceller for karaoke.
  E.audio = () => {
    const v = E.v();
    if (!v) return null;
    if (E.a && E.a.v === v) return E.a;
    try {
      const ctx = (E.ctx = E.ctx || new AudioContext());
      const src = ctx.createMediaElementSource(v);
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      wet.gain.value = 0;
      const split = ctx.createChannelSplitter(2);
      const inv = ctx.createGain();
      inv.gain.value = -1;
      const side = ctx.createGain();
      side.channelCount = 1;
      side.channelCountMode = "explicit";
      const low = ctx.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.value = 140;
      const sideHp = ctx.createBiquadFilter();
      sideHp.type = "highpass";
      sideHp.frequency.value = 140;
      src.connect(dry);
      src.connect(split);
      split.connect(side, 0);
      split.connect(inv, 1);
      inv.connect(side);
      side.connect(sideHp);
      sideHp.connect(wet);
      src.connect(low);
      low.connect(wet);
      const out = ctx.createGain();
      dry.connect(out);
      wet.connect(out);
      // 5-band equalizer, then a master gain the sleep timer fades.
      const eq = [[60, "lowshelf"], [230, "peaking"], [910, "peaking"], [3600, "peaking"], [14000, "highshelf"]].map(([f, type]) => {
        const b = ctx.createBiquadFilter();
        b.type = type;
        b.frequency.value = f;
        b.Q.value = 1;
        b.gain.value = 0;
        return b;
      });
      let node = out;
      for (const b of eq) { node.connect(b); node = b; }
      const master = ctx.createGain();
      node.connect(master);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.78;
      master.connect(an);
      an.connect(ctx.destination);
      E.a = { v, ctx, dry, wet, an, eq, master, buf: new Uint8Array(an.frequencyBinCount) };
      if (E.karaoke) E.setKaraoke(true);
      if (E.eqGains) E.setEq(E.eqGains);
      return E.a;
    } catch (e) {
      return null;
    }
  };
  E.setKaraoke = (on) => {
    E.karaoke = !!on;
    const a = E.audio();
    if (!a) return false;
    const t = a.ctx.currentTime;
    a.dry.gain.setTargetAtTime(on ? 0 : 1, t, 0.08);
    a.wet.gain.setTargetAtTime(on ? 1.35 : 0, t, 0.08);
    return true;
  };
  E.setEq = (gains) => {
    E.eqGains = gains;
    const a = E.audio();
    if (!a) return false;
    const t = a.ctx.currentTime;
    a.eq.forEach((b, i) => b.gain.setTargetAtTime(Number(gains[i]) || 0, t, 0.05));
    return true;
  };
  E.fade = (to, secs) => {
    const a = E.audio();
    if (!a) return false;
    const t = a.ctx.currentTime;
    a.master.gain.cancelScheduledValues(t);
    a.master.gain.setValueAtTime(a.master.gain.value, t);
    a.master.gain.linearRampToValueAtTime(to, t + Math.max(0.01, secs));
    return true;
  };
  E.levels = () => {
    const a = E.audio();
    if (!a) return null;
    if (a.ctx.state === "suspended") a.ctx.resume();
    a.an.getByteFrequencyData(a.buf);
    const out = [];
    const n = a.buf.length;
    // 24 log-spaced bands
    for (let i = 0; i < 24; i++) {
      const lo = Math.floor(Math.pow(n, i / 24)), hi = Math.max(lo + 1, Math.floor(Math.pow(n, (i + 1) / 24)));
      let s = 0;
      for (let j = lo; j < hi && j < n; j++) s += a.buf[j];
      out.push(Math.round(s / (hi - lo)));
    }
    return out;
  };
  E.state = () => {
    const p = E.p();
    if (!p || !p.getPlayerState) return null;
    const v = E.v();
    const d = (p.getVideoData && p.getVideoData()) || {};
    // "Are you still listening?" and similar prompts pause playback; confirm them.
    const ask = document.querySelector("ytmusic-you-there-renderer button, tp-yt-paper-dialog ytmusic-you-there-renderer #button");
    if (ask) ask.click();
    const skip = document.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button");
    if (skip) skip.click();
    let ps = "";
    try { ps = (p.getPlayerResponse && p.getPlayerResponse() && p.getPlayerResponse().playabilityStatus.status) || ""; } catch (e) {}
    return {
      s: p.getPlayerState(),
      t: v ? v.currentTime : p.getCurrentTime(),
      d: p.getDuration(),
      id: d.video_id || "",
      ad: p.classList.contains("ad-showing") || p.classList.contains("ad-interrupting"),
      paused: v ? v.paused : true,
      ps,
    };
  };
  E.load = (id, start, play) => {
    const p = E.p();
    if (!p) return false;
    if (play) p.loadVideoById({ videoId: id, startSeconds: start || 0 });
    else p.cueVideoById({ videoId: id, startSeconds: start || 0 });
    E.audio();
    return true;
  };
  return true;
})()`;
