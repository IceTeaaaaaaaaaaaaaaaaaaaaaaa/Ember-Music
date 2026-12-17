// Cards, shelves and track lists shared by every page.
import { memo, useRef, useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, Ellipsis, Heart, Play, Pause } from "lucide-react";
import type { Item, Ref, Shelf, Track } from "../../../core/types";
import { formatTime } from "../../../core/parse";
import { appStore, nav, openMenu, playerStore } from "../store";
import { isTrack, itemMenu, MenuContext, playItem, playTracks, setLiked, playRadio } from "../actions";
import { call } from "../api";
import { Art, Bars } from "./bits";

export function Links({ refs, fallback }: { refs: Ref[]; fallback?: string }) {
  if (!refs.length) return <>{fallback}</>;
  return (
    <>
      {refs.map((r, i) => (
        <span key={i}>
          {i > 0 && ", "}
          {r.id ? (
            <a
              className="link"
              onClick={(e) => {
                e.stopPropagation();
                nav({ name: "browse", id: r.id! });
              }}
            >
              {r.name}
            </a>
          ) : (
            r.name
          )}
        </span>
      ))}
    </>
  );
}

const kindLabel: Record<string, string> = { album: "Album", single: "Single", playlist: "Playlist", artist: "Artist", video: "Video", song: "Song", podcast: "Podcast", episode: "Episode" };

function openItem(item: Item) {
  if (isTrack(item)) return void playRadio(item);
  nav({ name: "browse", id: item.id, title: item.title });
}

export const Card = memo(function Card({ item }: { item: Item }) {
  const round = item.kind === "artist";
  const wide = item.kind === "video";
  const playingId = playerStore.use((s) => s.queue[s.index]?.id);
  const playing = isTrack(item) && playingId === item.id;
  return (
    <div className={`card ${wide ? "wide" : ""}`} onClick={() => openItem(item)} onContextMenu={(e) => openMenu(e, itemMenu(item))} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && openItem(item)}>
      <div className="card-art">
        <Art src={item.thumb} round={round} />
        {item.kind !== "artist" && (
          <button
            className="card-play"
            aria-label={`Play ${item.title}`}
            onClick={(e) => {
              e.stopPropagation();
              void playItem(item);
            }}
          >
            {playing ? <Bars /> : <Play size={18} fill="currentColor" />}
          </button>
        )}
      </div>
      <div className={`card-title ${round ? "center" : ""}`} title={item.title}>
        {item.explicit && <span className="explicit">E</span>}
        {item.title}
      </div>
      <div className={`card-sub ${round ? "center" : ""}`}>{round ? item.subtitle || "Artist" : item.artists.length && item.kind !== "playlist" ? <Links refs={item.artists} /> : item.subtitle || kindLabel[item.kind]}</div>
    </div>
  );
});

/** A horizontal carousel with soft edge arrows. */
export function Carousel({ items }: { items: Item[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ l: false, r: false });
  const check = () => {
    const el = ref.current;
    if (!el) return;
    setEdges({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  useEffect(() => {
    check();
    const ro = new ResizeObserver(check);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [items]);
  const by = (d: number) => ref.current?.scrollBy({ left: d * (ref.current.clientWidth - 120), behavior: "smooth" });
  return (
    <div className="carousel-wrap">
      {edges.l && (
        <button className="carousel-arrow left" onClick={() => by(-1)} aria-label="Scroll left">
          <ChevronLeft size={18} />
        </button>
      )}
      <div className="carousel" ref={ref} onScroll={check}>
        {items.map((it, i) => (
          <Card key={it.id + i} item={it} />
        ))}
      </div>
      {edges.r && (
        <button className="carousel-arrow right" onClick={() => by(1)} aria-label="Scroll right">
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}

/** Songs in a compact multi-column grid (like "Quick picks"). */
export function SongGrid({ items, source }: { items: Track[]; source: string }) {
  return (
    <div className="song-grid">
      {items.map((t, i) => (
        <TrackRow key={t.id + i} track={t} index={i} compact ctx={{ list: items, index: i, source }} />
      ))}
    </div>
  );
}

export function ShelfView({ shelf }: { shelf: Shelf }) {
  const tracks = shelf.items.filter(isTrack);
  const allTracks = tracks.length === shelf.items.length;
  return (
    <section className="shelf">
      {shelf.title && (
        <div className="shelf-head">
          <h2>{shelf.title}</h2>
          {shelf.more && (
            <button className="btn ghost sm" onClick={() => nav({ name: "browse", id: shelf.more!.browseId, params: shelf.more!.params, title: shelf.title })}>
              Show all
            </button>
          )}
        </div>
      )}
      {shelf.layout === "list" && allTracks ? (
        shelf.items.length > 6 ? (
          <SongGrid items={tracks} source={shelf.title} />
        ) : (
          <TrackList tracks={tracks} source={shelf.title} showAlbum />
        )
      ) : shelf.layout === "list" ? (
        <div className="row-list">
          {shelf.items.map((it, i) => (isTrack(it) ? <TrackRow key={i} track={it} index={i} ctx={{ list: tracks, index: tracks.indexOf(it), source: shelf.title }} /> : <ItemRow key={i} item={it} />))}
        </div>
      ) : (
        <Carousel items={shelf.items} />
      )}
    </section>
  );
}

/** Albums / artists / playlists as rows (search results, library lists). */
export function ItemRow({ item }: { item: Item }) {
  return (
    <div className="track-row item-row" onClick={() => openItem(item)} onContextMenu={(e) => openMenu(e, itemMenu(item))} tabIndex={0}>
      <Art src={item.thumb} size={44} round={item.kind === "artist"} />
      <div className="tr-main">
        <div className="tr-title">{item.title}</div>
        <div className="tr-sub">
          <span className="kind">{kindLabel[item.kind] ?? ""}</span>
          {item.subtitle && ` · ${item.subtitle}`}
        </div>
      </div>
      <button
        className="icon-btn tr-more"
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          openMenu({ clientX: r.left, clientY: r.bottom + 4 }, itemMenu(item));
        }}
        aria-label="More"
      >
        <Ellipsis size={17} />
      </button>
    </div>
  );
}

export const TrackRow = memo(function TrackRow({ track, index, ctx, compact, showAlbum, numbered }: { track: Track; index: number; ctx: MenuContext; compact?: boolean; showAlbum?: boolean; numbered?: boolean }) {
  const current = playerStore.use((s) => s.queue[s.index]?.id === track.id);
  const playing = playerStore.use((s) => s.playing);
  const liked = appStore.use((s) => s.liked.has(track.id));
  const start = () => {
    if (current) return void call("toggle");
    if (ctx.list) void playTracks(ctx.list, ctx.index ?? index, ctx.source ?? "");
    else void playRadio(track);
  };
  const lead = current ? (
    <Bars paused={!playing} />
  ) : numbered ? (
    <span className="tr-num">{index + 1}</span>
  ) : null;
  return (
    <div
      className={`track-row ${current ? "current" : ""} ${compact ? "compact" : ""}`}
      onDoubleClick={start}
      onClick={compact ? start : undefined}
      onContextMenu={(e) => openMenu(e, itemMenu(track, ctx))}
      onKeyDown={(e) => e.key === "Enter" && start()}
      tabIndex={0}
    >
      {numbered && (
        <div className="tr-lead">
          {lead}
          <button className="tr-lead-play" onClick={start} aria-label={current && playing ? "Pause" : "Play"}>
            {current && playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          </button>
        </div>
      )}
      {!numbered && (
        <div className="tr-art">
          <Art src={track.thumb} size={compact ? 42 : 40} />
          <button
            className="tr-art-play"
            onClick={(e) => {
              e.stopPropagation();
              start();
            }}
            aria-label="Play"
          >
            {current ? <Bars paused={!playing} /> : <Play size={15} fill="currentColor" />}
          </button>
        </div>
      )}
      <div className="tr-main">
        <div className="tr-title">
          {track.explicit && <span className="explicit">E</span>}
          {track.title}
        </div>
        <div className="tr-sub">
          <Links refs={track.artists} fallback={track.subtitle} />
          {compact && track.album?.name && (
            <>
              {" · "}
              {track.album.name}
            </>
          )}
        </div>
      </div>
      {showAlbum && !compact && (
        <div className="tr-album">
          {track.album?.id ? (
            <a className="link" onClick={(e) => (e.stopPropagation(), nav({ name: "browse", id: track.album!.id! }))}>
              {track.album.name}
            </a>
          ) : (
            track.album?.name ?? track.meta ?? ""
          )}
        </div>
      )}
      {!compact && (
        <button
          className={`icon-btn tr-like ${liked ? "on" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            void setLiked(track.id, !liked);
          }}
          aria-label={liked ? "Unlike" : "Like"}
        >
          <Heart size={16} fill={liked ? "currentColor" : "none"} />
        </button>
      )}
      {!compact && <div className="tr-dur">{track.duration ? formatTime(track.duration) : ""}</div>}
      <button
        className="icon-btn tr-more"
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          openMenu({ clientX: r.left - 180, clientY: r.bottom + 4 }, itemMenu(track, ctx));
        }}
        aria-label="More"
      >
        <Ellipsis size={17} />
      </button>
    </div>
  );
});

export function TrackList({ tracks, source, numbered, showAlbum, editablePlaylist, onRemoved }: { tracks: Track[]; source: string; numbered?: boolean; showAlbum?: boolean; editablePlaylist?: string; onRemoved?: () => void }) {
  // Render long lists in chunks so a 2,000-song playlist opens instantly.
  const [limit, setLimit] = useState(120);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => setLimit(120), [tracks]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setLimit((l) => l + 200), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [tracks, limit]);
  return (
    <div className="track-list">
      {tracks.slice(0, limit).map((t, i) => (
        <TrackRow key={t.id + ":" + i} track={t} index={i} numbered={numbered} showAlbum={showAlbum} ctx={{ list: tracks, index: i, source, editablePlaylist, onRemoved }} />
      ))}
      {limit < tracks.length && <div ref={sentinel} style={{ height: 1 }} />}
    </div>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton">
      <div className="sk-title" />
      {Array.from({ length: rows }).map((_, r) => (
        <div className="sk-row" key={r}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div className="sk-card" key={i} style={{ animationDelay: `${(r * 6 + i) * 40}ms` }} />
          ))}
        </div>
      ))}
    </div>
  );
}
