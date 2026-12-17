// Your listening: minutes, plays, top songs and artists, and a 14-day chart. All from this computer.
import { useState } from "react";
import { BarChart3, Play } from "lucide-react";
import { motion } from "motion/react";
import { call } from "../api";
import { nav, toast } from "../store";
import { useAsync } from "../lib/hooks";
import { playRadio } from "../actions";
import { Art, Empty, Glide } from "../components/bits";
import { Skeleton } from "../components/items";

interface Summary {
  days: number;
  minutes: number;
  plays: number;
  topSongs: { id: string; title: string; artists: { name: string; id?: string }[]; thumb: string; plays: number; minutes: number }[];
  topArtists: { name: string; id?: string; thumb: string; plays: number; minutes: number }[];
  daily: { day: string; minutes: number }[];
  hours: number[];
}

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 0, label: "All time" },
];

const fmtMinutes = (m: number) => (m >= 600 ? `${Math.round(m / 60)} h` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

export function StatsPage() {
  const [days, setDays] = useState(30);
  const { data, loading, reload } = useAsync<Summary>(() => call("stats", days), [days]);
  const empty = data && data.minutes === 0;
  return (
    <div className="page stats-page">
      <header className="page-head">
        <h1>Your listening</h1>
      </header>
      <div className="seg-pills">
        {RANGES.map((r) => (
          <button key={r.days} className={`pill-tab ${days === r.days ? "on" : ""}`} onClick={() => setDays(r.days)}>
            {days === r.days && <Glide id="stats-range" />}
            {r.label}
          </button>
        ))}
      </div>
      {loading && !data ? (
        <Skeleton rows={2} />
      ) : !data || empty ? (
        <Empty icon={<BarChart3 size={26} />} title="Nothing here yet" text="Play some music; your listening shows up here. It's kept on this computer only." />
      ) : (
        <>
          <div className="stat-tiles">
            <Tile value={fmtMinutes(data.minutes)} label="listened" />
            <Tile value={String(data.plays)} label={data.plays === 1 ? "play" : "plays"} />
            <Tile value={data.topArtists[0]?.name ?? "—"} label="top artist" small />
          </div>
          <section className="shelf">
            <div className="shelf-head">
              <h2>Last 14 days</h2>
            </div>
            <DailyChart daily={data.daily} />
          </section>
          <div className="stats-cols">
            <section className="shelf">
              <div className="shelf-head">
                <h2>Top songs</h2>
              </div>
              <ol className="rank-list">
                {data.topSongs.map((s, i) => (
                  <li key={s.id} className="rank-row" onDoubleClick={() => void playRadio({ kind: "song", id: s.id, title: s.title, subtitle: "", artists: s.artists, thumb: s.thumb })}>
                    <span className="rank-n">{i + 1}</span>
                    <Art src={s.thumb} size={40} />
                    <span className="rank-meta">
                      <b>{s.title}</b>
                      <small>{s.artists.map((a) => a.name).join(", ")}</small>
                    </span>
                    <span className="rank-num">{s.plays} {s.plays === 1 ? "play" : "plays"}</span>
                    <button className="icon-btn xs" title="Play this song's radio" aria-label={`Play ${s.title}`} onClick={() => void playRadio({ kind: "song", id: s.id, title: s.title, subtitle: "", artists: s.artists, thumb: s.thumb })}>
                      <Play size={13} fill="currentColor" />
                    </button>
                  </li>
                ))}
              </ol>
            </section>
            <section className="shelf">
              <div className="shelf-head">
                <h2>Top artists</h2>
              </div>
              <ol className="rank-list">
                {data.topArtists.map((a, i) => (
                  <li key={a.name + i} className={`rank-row ${a.id ? "link-row" : ""}`} onClick={() => a.id && nav({ name: "browse", id: a.id })}>
                    <span className="rank-n">{i + 1}</span>
                    <Art src={a.thumb} size={40} round />
                    <span className="rank-meta">
                      <b>{a.name}</b>
                      <small>{fmtMinutes(a.minutes)}</small>
                    </span>
                    <span className="rank-num">{a.plays} {a.plays === 1 ? "play" : "plays"}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
          <p className="stats-foot">
            Counted on this computer only; a song counts as a play after 30 seconds.{" "}
            <button
              className="link"
              onClick={async () => {
                await call("clearStats");
                toast("Listening history cleared");
                reload();
              }}
            >
              Clear history
            </button>
          </p>
        </>
      )}
    </div>
  );
}

function Tile({ value, label, small }: { value: string; label: string; small?: boolean }) {
  return (
    <div className="stat-tile">
      <div className={`stat-value ${small ? "small" : ""}`} title={value}>
        {value}
      </div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

/** One series (minutes per day): accent bars, no legend, a tooltip per bar. */
function DailyChart({ daily }: { daily: Summary["daily"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(30, ...daily.map((d) => d.minutes));
  const top = Math.ceil(max / 30) * 30;
  const fmtDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
  return (
    <div className="day-chart" role="img" aria-label={`Minutes listened per day: ${daily.map((d) => `${fmtDay(d.day)} ${d.minutes}`).join(", ")}`}>
      <div className="dc-grid" aria-hidden>
        <span style={{ bottom: "100%" }}>{fmtMinutes(top)}</span>
        <span style={{ bottom: "50%" }}>{fmtMinutes(top / 2)}</span>
        <span style={{ bottom: "0%" }}>0</span>
      </div>
      <div className="dc-bars">
        {daily.map((d, i) => (
          <div key={d.day} className={`dc-col ${hover === i ? "hover" : ""}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <motion.div className="dc-bar" initial={{ height: 0 }} animate={{ height: `${(d.minutes / top) * 100}%` }} transition={{ type: "spring", stiffness: 260, damping: 30, delay: i * 0.02 }} />
            {hover === i && (
              <div className="dc-tip">
                <b>{fmtMinutes(d.minutes)}</b>
                <span>{fmtDay(d.day)}</span>
              </div>
            )}
            <span className="dc-day">{i % 2 === daily.length % 2 ? fmtDay(d.day).split(" ")[0] : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
