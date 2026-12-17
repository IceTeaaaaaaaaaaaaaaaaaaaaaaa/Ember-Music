import { contextBridge, ipcRenderer } from "electron";

const CHANNELS = ["player", "time", "account", "update", "config", "discord", "mcp", "toast", "fullscreen"];

contextBridge.exposeInMainWorld("ember", {
  call: (name: string, ...args: unknown[]) => ipcRenderer.invoke("call", name, ...args),
  on: (channel: string, cb: (payload: unknown) => void) => {
    if (!CHANNELS.includes(channel)) throw new Error(`Unknown channel ${channel}`);
    const fn = (_e: unknown, payload: unknown) => cb(payload);
    ipcRenderer.on(channel, fn);
    return () => ipcRenderer.removeListener(channel, fn);
  },
  platform: process.platform,
});
