import { useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkCheck, Clock3, Compass, Ellipsis, Heart, Library as LibraryIcon, ListMusic, Play, Plus, Radio, Search as SearchIcon, Shuffle, Sparkles, UserRoundCheck, UserRoundPlus, WifiOff } from "lucide-react";
import type { Item, Page, Track } from "../../../core/types";
import { call, errText } from "../api";
import { appStore, nav, openMenu, replaceRoute, Route, toast } from "../store";
import { useAsync, useCurrent } from "../lib/hooks";
import type { StatsSummary } from "../../../core/stats";
import { needSignIn, playRadio, isTrack, itemMenu, newPlaylist, playItem, playlistOwnerMenu, playTracks, refreshLibrary, signIn, shareUrl } from "../actions";
import { Art, Empty, Glide, Logo, Spinner } from "../components/bits";
import { StatsPage } from "./stats";
import { Card, ItemRow, Links, ShelfView, Skeleton, TrackList } from "../components/items";

function ErrorState({ error, retry }: { error: string; retry: () => void }) {
  return (
    <Empty
      icon={<WifiOff size={26} />}
      title="YouTube Music didn't answer"
      text={error}
      action={
        <button className="btn ghost" onClick={retry}>
          Try again
        </button>
      }
    />
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Late night listening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** Revolut-style header: a label, one big number, a pill, and round quick actions. */
function HomeHero({ name }: { name?: string }) {
  const refresh = appStore.use((s) => s.refreshKey);
  const { data } = useAsync<StatsSummary>(() => call("stats", 1), [refresh]);
  const t = useCurrent();
  const mins = Math.round(data?.minutes ?? 0);
  const hrs = Math.floor(mins / 60);
  const top = data?.topArtists[0]?.name;
  const actions: { label: string; icon: React.ReactNode; run: () => void }[] = [
    { label: "Shuffle likes", icon: <Shuffle size={22} />, run: () => (needSignIn() ? undefined : void call("playPlaylistId", "LM", "Liked songs", true)) },
    { label: "Radio", icon: <Radio size={22} />, run: () => (t ? playRadio(t, `${t.title} radio`) : nav({ name: "explore" })) },
    { label: "Library", icon: <LibraryIcon size={22} />, run: () => nav({ name: "library" }) },
    { label: "Themes", icon: <Sparkles size={22} />, run: () => appStore.set({ settings: "appearance" }) },
  ];
  return (
    <section className="home-hero">
      <div className="hh-label">
        {greeting()}
        {name ? `, ${name.split(" ")[0]}` : ""}
      </div>
      <div className="hh-big">
        {hrs > 0 ? (
          <>
            {hrs}
            <small>h </small>
            {mins % 60}
            <small>m</small>
          </>
        ) : (
          <>
            {mins}
            <small> min</small>
          </>
        )}
      </div>
      <div className="hh-sub">
        listened today{data && data.plays > 0 ? ` · ${data.plays} ${data.plays === 1 ? "song" : "songs"}` : ""}
        {top ? ` · mostly ${top}` : ""}
      </div>
      <button className="hh-pill liquid" onClick={() => nav({ name: "stats" })}>
        Your stats
      </button>
      <div className="hh-actions">
        {actions.map((a) => (
          <button key={a.label} className="hh-act" onClick={a.run}>
            <span className="hh-ico liquid">{a.icon}</span>
            <span>{a.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const refresh = appStore.use((s) => s.refreshKey);
  const signedIn = appStore.use((s) => s.account.signedIn);
  const name = appStore.use((s) => s.account.name);
  const [chip, setChip] = useState<string | undefined>();
  const { data, error, loading, reload, setData } = useAsync<Page>(() => (chip ? call("browse", "FEmusic_home", chip) : call("home")), [refresh, signedIn, chip]);
  const [loadingMore, setLoadingMore] = useState(false);
  // The home feed is endless: pull more shelves near the bottom.
  const more = async () => {
    if (!data?.continuation || loadingMore) return;
    setLoadingMore(true);
    try {
      const c = await call("more", data.continuation);
      setData({ ...data, shelves: [...data.shelves, ...c.shelves], continuation: c.continuation });
    } catch {
      setData({ ...data, continuation: undefined });
    } finally {
      setLoadingMore(false);
    }
  };
  return (
    <div className="page">
      <HomeHero name={signedIn ? name : undefined} />
      {data?.chips && data.chips.length > 0 && (
        <div className="chips">
          {data.chips.slice(0, 12).map((c) => (
            <button key={c.params} className={`chip ${chip === c.params ? "on" : ""}`} onClick={() => setChip(chip === c.params ? undefined : c.params)}>
              {chip === c.params && <Glide id="chip" />}
              {c.title}
            </button>
          ))}
        </div>
      )}
      {!signedIn && !loading && (
        <div className="connect-card">
          <Logo size={26} />
          <div>
            <strong>Connect YouTube Music</strong>
            <p>Sign in once to bring your liked songs, playlists, albums and recommendations into Ember.</p>
          </div>
          <button className="btn primary" onClick={() => void signIn()}>
            Sign in
          </button>
        </div>
      )}
      {loading && !data ? <Skeleton /> : error && !data ? <ErrorState error={error} retry={reload} /> : data?.shelves.map((s, i) => <ShelfView key={s.title + i} shelf={s} />)}
      {data?.continuation && <LoadMore onVisible={more} busy={loadingMore} />}
    </div>
  );
}

function LoadMore({ onVisible, busy }: { onVisible: () => void; busy: boolean }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && onVisible(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [el, onVisible]);
  return <div ref={setEl} className="load-more">{busy && <Spinner />}</div>;
}

export function ExplorePage() {
  const { data, error, loading, reload } = useAsync<Page>(() => call("browse", "FEmusic_explore"), []);
  const charts = useAsync<Page>(() => call("browse", "FEmusic_charts"), []);
  return (
    <div className="page">
      <header className="page-head">
        <h1>Explore</h1>
        <p className="lede">New releases, charts and moods from YouTube Music.</p>
      </header>
      {loading && !data ? <Skeleton /> : error ? <ErrorState error={error} retry={reload} /> : data?.shelves.map((s, i) => <ShelfView key={i} shelf={s} />)}
      {charts.data?.shelves.map((s, i) => <ShelfView key={"c" + i} shelf={{ ...s, title: s.title ? `Charts · ${s.title}` : "Charts" }} />)}
    </div>
  );
}

const FILTERS = [
  { id: undefined, label: "All" },
  { id: "songs", label: "Songs" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
  { id: "playlists", label: "Playlists" },
  { id: "videos", label: "Videos" },
];

export function SearchPage({ q, filter }: { q: string; filter?: string }) {
  const { data, error, loading, reload } = useAsync<Page | null>(() => (q.trim() ? call("search", q, filter) : Promise.resolve(null)), [q, filter]);
  const [top, ...rest] = data?.shelves ?? [];
  const hasTop = top?.title === "Top result" && top.items.length > 0;
  const shelves = hasTop ? rest : data?.shelves ?? [];
  return (
    <div className="page">
      <header className="page-head">
        <h1>{q}</h1>
      </header>
      <div className="seg-pills">
        {FILTERS.map((f) => (
          <button key={f.label} className={`pill-tab ${filter === f.id ? "on" : ""}`} onClick={() => replaceRoute({ name: "search", q, filter: f.id })}>
            {filter === f.id && <Glide id="search-tab" />}
            {f.label}
          </button>
        ))}
      </div>
      {loading ? (
        <div className="center-pad">
          <Spinner />
        </div>
      ) : error ? (
        <ErrorState error={error} retry={reload} />
      ) : !data || !data.shelves.length ? (
        <Empty icon={<SearchIcon size={26} />} title="No results" text="Check the spelling, or try an artist or album name." />
      ) : (
        <>
          {hasTop && <TopResult item={top.items[0]} songs={(shelves[0]?.items ?? []).filter(isTrack).slice(0, 4)} />}
          {(hasTop && shelves[0]?.items.every(isTrack) ? shelves.slice(1) : shelves).map((s, i) =>
            filter && s.layout === "list" && !s.items.every(isTrack) ? (
              <section className="shelf" key={i}>
                <div className="row-list">{s.items.map((it, j) => <ItemRow key={j} item={it} />)}</div>
              </section>
            ) : filter && s.items.every(isTrack) ? (
              <section className="shelf" key={i}>
                <TrackList tracks={s.items as Track[]} source={`Search · ${q}`} showAlbum />
              </section>
            ) : (
              <ShelfView key={i} shelf={s.title ? s : { ...s, title: "" }} />
            ),
          )}
        </>
      )}
    </div>
  );
}

function TopResult({ item, songs }: { item: Item; songs: Track[] }) {
  const open = () => (isTrack(item) ? void playItem(item) : nav({ name: "browse", id: item.id }));
  return (
    <section className="top-result">
      <div className="top-card" onClick={open} onContextMenu={(e) => openMenu(e, itemMenu(item))}>
        <Art src={item.thumb} size={112} round={item.kind === "artist"} />
        <div className="top-meta">
          <div className="top-title">{item.title}</div>
          <div className="muted">{item.subtitle || item.kind}</div>
          <button
            className="btn primary"
            onClick={(e) => {
              e.stopPropagation();
              void playItem(item);
            }}
          >
            <Play size={15} fill="currentColor" /> Play
          </button>
        </div>
      </div>
      {songs.length > 0 && (
        <div className="top-songs">
          <TrackList tracks={songs} source="Search" />
        </div>
      )}
    </section>
  );
}

export function BrowsePage({ id, params, title }: { id: string; params?: string; title?: string }) {
  if (id.startsWith("MPRE") || id.startsWith("VL") || id.startsWith("PL") || id.startsWith("OLAK")) return <CollectionPage id={id.startsWith("PL") || id.startsWith("OLAK") ? "VL" + id : id} />;
  if (id.startsWith("UC") && !params) return <ArtistPage id={id} />;
  return <GenericPage id={id} params={params} title={title} />;
}

function GenericPage({ id, params, title }: { id: string; params?: string; title?: string }) {
  const { data, error, loading, reload } = useAsync<Page>(() => call("browse", id, params), [id, params]);
  const tracks = data?.tracks;
  return (
    <div className="page">
      <header className="page-head">
        <h1>{data?.header?.title || title || ""}</h1>
      </header>
      {loading ? <Skeleton /> : error ? <ErrorState error={error} retry={reload} /> : null}
      {tracks && tracks.length > 0 && <TrackList tracks={tracks} source={title ?? ""} showAlbum />}
      {data?.shelves.map((s, i) =>
        s.layout === "cards" && data.shelves.length === 1 ? (
          <div className="grid" key={i}>
            {s.items.map((it, j) => (
              <Card key={j} item={it} />
            ))}
          </div>
        ) : (
          <ShelfView key={i} shelf={s} />
        ),
      )}
    </div>
  );
}

/** Album or playlist. */
export function CollectionPage({ id }: { id: string }) {
  const refresh = appStore.use((s) => s.refreshKey);
  const { data, error, loading, reload } = useAsync<Page>(() => (id.startsWith("VL") ? call("playlist", id) : call("browse", id)), [id, refresh]);
  const playlists = appStore.use((s) => s.playlists);
  const signedIn = appStore.use((s) => s.account.signedIn);
  const h = data?.header;
  const tracks = data?.tracks ?? [];
  const totalSecs = useMemo(() => tracks.reduce((a, t) => a + (t.duration ?? 0), 0), [tracks]);
  const inLibrary = h?.saved ?? playlists.some((p) => p.id === id);
  const [saved, setSaved] = useState<boolean | undefined>(undefined);
  useEffect(() => setSaved(undefined), [id]);
  const isSaved = saved ?? inLibrary;
  const isLiked = id === "VLLM";
  if (loading && !data) return <div className="page"><Skeleton rows={2} /></div>;
  if (error || !data) return <div className="page"><ErrorState error={error} retry={reload} /></div>;
  const kindName = h?.kind === "album" ? (h.subtitle.split(" • ")[0] || "Album") : "Playlist";
  const asItem: Item = { kind: h?.kind === "album" ? "album" : "playlist", id, title: h?.title ?? "", subtitle: h?.subtitle ?? "", artists: h?.artists ?? [], thumb: h?.thumb ?? "", playlistId: h?.playlistId };
  const toggleSave = async () => {
    const pid = h?.playlistId ?? id.replace(/^VL/, "");
    if (!signedIn) return void signIn();
    try {
      await call("savePlaylist", pid, !isSaved);
      setSaved(!isSaved);
      toast(isSaved ? "Removed from library" : "Saved to library");
      void refreshLibrary();
    } catch (e) {
      toast(errText(e), "error");
    }
  };
  const meta = [h?.kind === "album" ? h.subtitle.split(" • ").slice(1).join(" • ") : h?.subtitle, h?.second || (tracks.length ? `${tracks.length} songs · ${Math.round(totalSecs / 60)} min` : "")].filter(Boolean).join(" · ").replace(/ • /g, " · ");
  return (
    <div className="page collection">
      <header className="hero">
        <div className="hero-art">{isLiked ? <div className="liked-art"><Heart size={64} fill="currentColor" /></div> : <Art src={h?.thumb} />}</div>
        <div className="hero-meta">
          <p className="eyebrow">{isLiked ? "Your favorites" : kindName}</p>
          <h1 className="hero-title">{isLiked ? "Liked songs" : h?.title}</h1>
          {h?.artists.length ? (
            <p className="hero-artists">
              <Links refs={h.artists} />
            </p>
          ) : null}
          <p className="muted small">{meta}</p>
          {h?.description && <p className="hero-desc">{h.description}</p>}
          <div className="hero-actions">
            <button className="btn primary lg" disabled={!tracks.length} onClick={() => void playTracks(tracks, 0, h?.title ?? "")}>
              <Play size={16} fill="currentColor" /> Play
            </button>
            <button className="btn ghost lg" disabled={!tracks.length} onClick={() => void playTracks(tracks, 0, h?.title ?? "", true)}>
              <Shuffle size={16} /> Shuffle
            </button>
            {!h?.editable && !isLiked && (
              <button className={`icon-btn lg ${isSaved ? "on" : ""}`} onClick={toggleSave} aria-label={isSaved ? "Remove from library" : "Save to library"} title={isSaved ? "In your library" : "Save to library"}>
                {isSaved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
              </button>
            )}
            <button
              className="icon-btn lg"
              aria-label="More"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const extra = h?.editable ? [{ separator: true }, ...playlistOwnerMenu(id, h.title, reload)] : [];
                openMenu({ clientX: r.left, clientY: r.bottom + 6 }, [
                  ...itemMenu(asItem).filter((m) => m.label !== "Copy link" && m.label !== "Play" && m.label !== "Shuffle"),
                  ...(h?.playlistId ? [{ label: "Start radio", icon: <Radio size={16} />, onClick: () => void call("playPlaylistId", "RDAMPL" + h.playlistId, `${h.title} radio`) }] : []),
                  { label: "Copy link", onClick: () => void call("copy", shareUrl(asItem)).then(() => toast("Link copied")) },
                  ...extra,
                ]);
              }}
            >
              <Ellipsis size={19} />
            </button>
          </div>
        </div>
      </header>
      {tracks.length ? (
        <TrackList tracks={tracks} source={h?.title ?? ""} numbered={h?.kind === "album"} showAlbum={h?.kind !== "album"} editablePlaylist={h?.editable ? id : undefined} onRemoved={reload} />
      ) : (
        <Empty icon={<ListMusic size={26} />} title={isLiked ? "No liked songs yet" : "This playlist is empty"} text={isLiked ? "Tap the heart on any song to keep it here." : "Right-click any song and choose Add to playlist."} />
      )}
      {data.shelves.map((s, i) => (
        <ShelfView key={i} shelf={s} />
      ))}
    </div>
  );
}

export function ArtistPage({ id }: { id: string }) {
  const { data, error, loading, reload } = useAsync<Page>(() => call("browse", id), [id]);
  const [subscribed, setSubscribed] = useState<boolean | undefined>();
  const [bannerFailed, setBannerFailed] = useState(false);
  useEffect(() => (setSubscribed(undefined), setBannerFailed(false)), [id]);
  const h = data?.header;
  if (loading && !data) return <div className="page"><Skeleton /></div>;
  if (error || !data || !h) return <div className="page"><ErrorState error={error || "Artist not found"} retry={reload} /></div>;
  const sub = subscribed ?? h.subscribed ?? false;
  const toggleSub = async () => {
    if (!appStore.get().account.signedIn) return void signIn();
    try {
      await call("subscribe", h.channelId ?? id, !sub);
      setSubscribed(!sub);
      toast(sub ? `Unsubscribed from ${h.title}` : `Subscribed to ${h.title}`);
    } catch (e) {
      toast(errText(e), "error");
    }
  };
  return (
    <div className="page artist">
      <header className={`artist-hero ${!h.thumb || bannerFailed ? "no-banner" : ""}`}>
        {h.thumb && !bannerFailed && <img className="artist-banner" src={h.thumb} alt="" draggable={false} onError={() => setBannerFailed(true)} />}
        <div className="artist-fade" />
        <div className="artist-meta">
          <h1 className="artist-name">{h.title}</h1>
          <p className="muted">{[h.subtitle, h.subscribers && `${h.subscribers} subscribers`].filter(Boolean).join(" · ")}</p>
          <div className="hero-actions">
            {h.shufflePlaylistId && (
              <button className="btn primary lg" onClick={() => void call("playPlaylistId", h.shufflePlaylistId, h.title, true)}>
                <Shuffle size={16} /> Shuffle
              </button>
            )}
            {h.radioPlaylistId && (
              <button className="btn ghost lg" onClick={() => void call("playPlaylistId", h.radioPlaylistId, `${h.title} radio`)}>
                <Radio size={16} /> Radio
              </button>
            )}
            <button className={`btn ghost lg ${sub ? "on" : ""}`} onClick={toggleSub}>
              {sub ? <UserRoundCheck size={16} /> : <UserRoundPlus size={16} />} {sub ? "Subscribed" : "Subscribe"}
            </button>
          </div>
        </div>
      </header>
      {data.shelves.map((s, i) => (
        <ShelfView key={i} shelf={s} />
      ))}
      {h.description && (
        <section className="shelf about">
          <h2>About</h2>
          <p className="hero-desc wide">{h.description}</p>
        </section>
      )}
    </div>
  );
}

const LIB_TABS = [
  { id: "playlists", label: "Playlists", browse: "FEmusic_liked_playlists" },
  { id: "albums", label: "Albums", browse: "FEmusic_liked_albums" },
  { id: "artists", label: "Artists", browse: "FEmusic_library_corpus_track_artists" },
  { id: "songs", label: "Songs", browse: "FEmusic_liked_videos" },
] as const;

export function LibraryPage({ tab = "playlists" }: { tab?: (typeof LIB_TABS)[number]["id"] }) {
  const signedIn = appStore.use((s) => s.account.signedIn);
  const refresh = appStore.use((s) => s.refreshKey);
  const t = LIB_TABS.find((x) => x.id === tab) ?? LIB_TABS[0];
  const { data, error, loading, reload } = useAsync<Page | null>(() => (signedIn ? call("browse", t.browse) : Promise.resolve(null)), [t.browse, signedIn, refresh]);
  const items = (data?.shelves ?? []).flatMap((s) => s.items).filter((i) => i.id !== "VLSE");
  const tracks = [...(data?.tracks ?? []), ...items.filter(isTrack)];
  const others = items.filter((i) => !isTrack(i));
  return (
    <div className="page">
      <header className="page-head row">
        <h1>Library</h1>
        {tab === "playlists" && signedIn && (
          <button className="btn ghost" onClick={() => newPlaylist()}>
            <Plus size={16} /> New playlist
          </button>
        )}
      </header>
      <div className="seg-pills">
        {LIB_TABS.map((x) => (
          <button key={x.id} className={`pill-tab ${x.id === t.id ? "on" : ""}`} onClick={() => replaceRoute({ name: "library", tab: x.id })}>
            {x.id === t.id && <Glide id="lib-tab" />}
            {x.label}
          </button>
        ))}
      </div>
      {!signedIn ? (
        <Empty
          icon={<LibraryIcon size={26} />}
          title="Your library lives on YouTube Music"
          text="Sign in once and your playlists, albums and artists show up here."
          action={
            <button className="btn primary" onClick={() => void signIn()}>
              Sign in to YouTube Music
            </button>
          }
        />
      ) : loading && !data ? (
        <Skeleton rows={2} />
      ) : error ? (
        <ErrorState error={error} retry={reload} />
      ) : tracks.length && !others.length ? (
        <TrackList tracks={tracks} source="Library" showAlbum />
      ) : others.length ? (
        <div className="grid">
          {others.map((it, i) => (
            <Card key={it.id + i} item={it} />
          ))}
        </div>
      ) : (
        <Empty icon={<LibraryIcon size={26} />} title={`No ${t.label.toLowerCase()} yet`} text="Save albums and playlists with the bookmark button, and they'll gather here." />
      )}
    </div>
  );
}

export function HistoryPage() {
  const signedIn = appStore.use((s) => s.account.signedIn);
  const { data, error, loading, reload } = useAsync<Page | null>(() => (signedIn ? call("browse", "FEmusic_history") : Promise.resolve(null)), [signedIn]);
  return (
    <div className="page">
      <header className="page-head">
        <h1>History</h1>
      </header>
      {!signedIn ? (
        <Empty icon={<Clock3 size={26} />} title="Sign in to see what you've played" action={<button className="btn primary" onClick={() => void signIn()}>Sign in</button>} />
      ) : loading ? (
        <Skeleton rows={2} />
      ) : error ? (
        <ErrorState error={error} retry={reload} />
      ) : (
        data?.shelves.map((s, i) => (
          <section className="shelf" key={i}>
            <div className="shelf-head">
              <h2>{s.title}</h2>
            </div>
            <TrackList tracks={s.items.filter(isTrack)} source="History" showAlbum />
          </section>
        ))
      )}
    </div>
  );
}

export function RoutePage({ r }: { r: Route }) {
  switch (r.name) {
    case "home":
      return <HomePage />;
    case "explore":
      return <ExplorePage />;
    case "search":
      return <SearchPage q={r.q} filter={r.filter} />;
    case "browse":
      return <BrowsePage id={r.id} params={r.params} title={r.title} />;
    case "library":
      return <LibraryPage tab={r.tab} />;
    case "liked":
      return <CollectionPage id="VLLM" />;
    case "history":
      return <HistoryPage />;
    case "stats":
      return <StatsPage />;
  }
}

export const routeIcon = { home: Compass };
