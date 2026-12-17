// Sleep timer menu, equalizer presets and saving the queue as a playlist.
import { Moon, Timer, TimerOff } from "lucide-react";
import { call } from "../api";
import { MenuItem, playerStore, toast } from "../store";
import { newPlaylist } from "../actions";

export const EQ_BANDS = ["60", "230", "910", "3.6k", "14k"];
export const EQ_PRESETS: { id: string; name: string; gains: number[] }[] = [
  { id: "flat", name: "Flat", gains: [0, 0, 0, 0, 0] },
  { id: "bass", name: "Bass boost", gains: [6, 4, 0, 0, 0] },
  { id: "warm", name: "Warm", gains: [3, 2, 0, -1, -2] },
  { id: "vocal", name: "Vocals", gains: [-2, 0, 3, 3, 0] },
  { id: "bright", name: "Treble", gains: [0, 0, 0, 3, 5] },
  { id: "loud", name: "Loudness", gains: [5, 2, -1, 2, 4] },
  { id: "night", name: "Late night", gains: [-3, -1, 1, 1, -3] },
];

export function sleepLabel(sleepAt: number, sleepEnd: boolean, now = Date.now()): string {
  if (sleepEnd) return "End of song";
  if (!sleepAt) return "";
  const m = Math.max(0, Math.ceil((sleepAt - now) / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

export function setSleep(v: number | "end") {
  void call("sleep", v);
  if (v === 0) toast("Sleep timer off");
  else toast(v === "end" ? "Music stops when this song ends" : `Music stops in ${v >= 60 ? `${v / 60} h` : `${v} min`}`, "info");
}

export function sleepMenu(): MenuItem[] {
  const s = playerStore.get();
  const on = !!s.sleepAt || s.sleepEnd;
  const opts: MenuItem[] = [15, 30, 45, 60, 90].map((m) => ({ label: m >= 60 ? `${m / 60 === 1 ? "1 hour" : "1½ hours"}` : `${m} minutes`, icon: <Timer size={15} />, onClick: () => setSleep(m) }));
  return [
    ...opts,
    { label: "End of this song", icon: <Moon size={15} />, checked: s.sleepEnd, onClick: () => setSleep("end") },
    ...(on ? [{ separator: true }, { label: "Turn off sleep timer", icon: <TimerOff size={15} />, onClick: () => setSleep(0) }] : []),
  ];
}

export function saveQueueAsPlaylist() {
  const ids = [...new Set(playerStore.get().queue.map((t) => t.id))];
  if (!ids.length) return toast("The queue is empty", "info");
  newPlaylist(ids);
}
