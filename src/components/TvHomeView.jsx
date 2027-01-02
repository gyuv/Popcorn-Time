import { useState, useEffect, useMemo, useRef } from "react";
import MediaCard from "./MediaCard";
import ToolTiles from "./home/ToolTiles";
import TvStage from "./home/TvStage";
import TvAmbient from "./TvAmbient";
import {
  PlayIcon,
  FilterIcon,
  SlidersIcon,
  WifiOffIcon,
  CheckIcon,
  CloseIcon,
} from "./Icons";
import { tmdbFetch } from "../utils/api";
import {
  loadUpcomingForShows,
  formatAirCountdown,
} from "../utils/upcomingEpisodes";
import {
  PREFERRED_LANGUAGES,
  loadTvPrefs,
  saveTvPrefs,
} from "../utils/tvPrefs";
import {
  CATEGORIES,
  GENRES,
  SORTS,
  RATINGS,
  useDiscoverResults,
} from "../utils/discover";
import {
  ensureInitialFocus,
  getGamepadFocus,
  setGamepadFocus,
  clearGamepadFocus,
} from "../utils/gamepadSpatialNav";

export default function TvHomeView({
  trending,
  trendingTV,
  loading,
  offline,
  onRetry,
  onSelect,
  progress,
  inProgress,
  watched,
  onMarkWatched,
  onMarkUnwatched,
  recommendedItems,
  topRatedItems,
  ratingsMap,
  getRating,
  itemRestricted,
  saved,
  favorites,
  apiKey,
  onOpenPrefs,
  tonight,
  pool,
  rowStyle,
  layout,
  onNavigate,
  active = true,
}) {
  const [prefs, setPrefs] = useState(loadTvPrefs);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const rowsRef = useRef(null);
  const filterRef = useRef(null);
  const shelfItems = useRef({}); // what each row shows, for the stage
  const [animeItems, setAnimeItems] = useState([]);
  const [favoriteShowsEnriched, setFavoriteShowsEnriched] = useState([]);
  const [upcomingItems, setUpcomingItems] = useState([]);
  const [langMovies, setLangMovies] = useState(null);
  const [langTV, setLangTV] = useState(null);
  const [langTopRated, setLangTopRated] = useState(null);
  const [latestMovies, setLatestMovies] = useState([]);

  useEffect(() => {
    const handler = (e) => setPrefs(e.detail || loadTvPrefs());
    window.addEventListener("popcorntime:tv-prefs-changed", handler);
    return () =>
      window.removeEventListener("popcorntime:tv-prefs-changed", handler);
  }, []);

  const setFilter = (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveTvPrefs(next);
  };

  const toggleLanguage = (code) => {
    const cur = prefs.preferredLanguages || [];
    const next = cur.includes(code)
      ? cur.filter((c) => c !== code)
      : [...cur, code];
    setFilter({ preferredLanguages: next });
  };

  const selectedLangs = prefs.preferredLanguages || [];
  const langQueryParam =
    selectedLangs.length > 0
      ? `&with_original_language=${selectedLangs.join("|")}`
      : "";

  // When preferred languages are selected, fetch language-specific Home shelves & Hero
  useEffect(() => {
    if (!apiKey || offline) return;
    if (selectedLangs.length === 0) {
      setLangMovies(null);
      setLangTV(null);
      setLangTopRated(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      tmdbFetch(
        `/discover/movie?sort_by=popularity.desc&vote_count.gte=20${langQueryParam}&page=1`,
        apiKey,
      ).then((d) =>
        (d.results || []).map((i) => ({ ...i, media_type: "movie" })),
      ),
      tmdbFetch(
        `/discover/tv?sort_by=popularity.desc&vote_count.gte=15${langQueryParam}&page=1`,
        apiKey,
      ).then((d) => (d.results || []).map((i) => ({ ...i, media_type: "tv" }))),
      tmdbFetch(
        `/discover/movie?sort_by=vote_average.desc&vote_count.gte=100${langQueryParam}&page=1`,
        apiKey,
      ).then((d) =>
        (d.results || []).map((i) => ({ ...i, media_type: "movie" })),
      ),
    ])
      .then(([movies, tv, topM]) => {
        if (cancelled) return;
        setLangMovies(movies);
        setLangTV(tv);
        setLangTopRated(topM);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiKey, offline, langQueryParam, selectedLangs.length]);

  // Fetch Latest Movies (respects preferred content languages)
  useEffect(() => {
    if (!apiKey || offline) return;
    let cancelled = false;
    const now = new Date();
    const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const minVotes = selectedLangs.length > 0 ? 3 : 20;
    tmdbFetch(
      `/discover/movie?sort_by=primary_release_date.desc&primary_release_date.lte=${todayLocal}&vote_count.gte=${minVotes}${langQueryParam}&page=1`,
      apiKey,
    )
      .then((d) => {
        if (cancelled) return;
        const list = (d.results || [])
          .filter((m) => m.poster_path)
          .slice(0, 14)
          .map((m) => ({ ...m, media_type: "movie" }));
        setLatestMovies(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiKey, offline, langQueryParam, selectedLangs.length]);

  const effectiveMovies = useMemo(
    () =>
      langMovies ??
      trending.slice(0, 14).map((i) => ({ ...i, media_type: "movie" })),
    [langMovies, trending],
  );
  const effectiveTV = useMemo(
    () =>
      langTV ??
      trendingTV.slice(0, 14).map((i) => ({ ...i, media_type: "tv" })),
    [langTV, trendingTV],
  );
  const effectiveTopRated = useMemo(
    () => langTopRated ?? topRatedItems,
    [langTopRated, topRatedItems],
  );

  // Spotlight slides: interleave top 3 trending/preferred movies + top 2 series
  const heroSlides = useMemo(() => {
    const m = effectiveMovies.slice(0, 3);
    const t = effectiveTV.slice(0, 2);
    const out = [];
    for (let i = 0; i < 3; i++) {
      if (m[i]) out.push(m[i]);
      if (t[i]) out.push(t[i]);
    }
    return out.filter((x) => x.backdrop_path && !itemRestricted(x));
  }, [effectiveMovies, effectiveTV, itemRestricted]);

  const hasHero = heroSlides.length > 0;

  useEffect(() => {
    if (loading || offline || !hasHero) return;
    const t = setTimeout(() => {
      const cur = getGamepadFocus();
      if (!cur || cur.closest(".tv-topbar")) {
        clearGamepadFocus();
        ensureInitialFocus();
      }
    }, 80);
    return () => clearTimeout(t);
  }, [loading, offline, hasHero]);

  // Fetch Anime Spotlight shelf
  useEffect(() => {
    if (!apiKey || offline) return;
    let cancelled = false;
    tmdbFetch(
      "/discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=1",
      apiKey,
    )
      .then((data) => {
        if (cancelled) return;
        setAnimeItems(
          (data.results || []).slice(0, 14).map((i) => ({
            ...i,
            media_type: "tv",
            original_language: i.original_language || "ja",
          })),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiKey, offline]);

  // Fetch Favorite TV Shows schedule & Upcoming Releases (personalized favorites + airing soon)
  useEffect(() => {
    if (!apiKey || offline) return;
    let cancelled = false;
    const favTvs = (favorites || []).filter(
      (f) => (f.media_type || (f.first_air_date ? "tv" : "movie")) === "tv",
    );
    const savedTvs = (saved || []).filter(
      (s) => (s.media_type || (s.first_air_date ? "tv" : "movie")) === "tv",
    );
    const progTvs = (inProgress || []).filter((p) => p.media_type === "tv");
    const trackedPool = [...favTvs, ...savedTvs, ...progTvs];

    Promise.all([
      loadUpcomingForShows(favTvs, apiKey),
      loadUpcomingForShows(trackedPool, apiKey),
      tmdbFetch(`/tv/on_the_air?page=1${langQueryParam}`, apiKey)
        .then((d) =>
          (d.results || []).slice(0, 10).map((i) => ({
            ...i,
            media_type: "tv",
            _releaseLabel: "Airing Now",
          })),
        )
        .catch(() => []),
      tmdbFetch(`/movie/upcoming?page=1${langQueryParam}`, apiKey)
        .then((d) =>
          (d.results || []).slice(0, 8).map((i) => ({
            ...i,
            media_type: "movie",
            _releaseLabel: i.release_date
              ? formatAirCountdown(i.release_date)?.label || i.release_date
              : "Upcoming",
          })),
        )
        .catch(() => []),
    ])
      .then(([favEnriched, trackedEnriched, onTheAir, upcomingMovies]) => {
        if (cancelled) return;
        const inProgById = new Map(progTvs.map((p) => [p.id, p]));
        setFavoriteShowsEnriched(
          favEnriched.map((show) => {
            const progMatch = inProgById.get(show.id);
            return progMatch
              ? {
                  ...show,
                  season: progMatch.season,
                  episode: progMatch.episode,
                  episodeName: progMatch.episodeName,
                }
              : show;
          }),
        );

        const withNext = trackedEnriched
          .filter((t) => t._nextEp != null)
          .sort((a, b) => (a._daysUntil ?? 9999) - (b._daysUntil ?? 9999));
        const seen = new Set(withNext.map((i) => `tv_${i.id}`));
        const merged = [...withNext];
        for (const item of [...onTheAir, ...upcomingMovies]) {
          const k = `${item.media_type}_${item.id}`;
          if (seen.has(k)) continue;
          seen.add(k);
          merged.push(item);
        }
        setUpcomingItems(merged.slice(0, 16));
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [apiKey, offline, favorites, saved, inProgress, langQueryParam]);

  const {
    isFiltered,
    items: discoverItems,
    loading: discoverLoading,
    loadingMore: discoverLoadingMore,
    hasMore: discoverHasMore,
    totalResults: discoverTotalResults,
    loadMore: loadMoreDiscover,
    sentinelRef: discoverSentinelRef,
  } = useDiscoverResults({
    apiKey,
    offline,
    prefs,
    langQueryParam,
    itemRestricted,
  });

  // Filters and result grids use the whole screen instead of the stage.
  const gridMode = isFiltered || filtersOpen;
  useEffect(() => {
    if (rowsRef.current) rowsRef.current.scrollTop = 0;
  }, [
    gridMode,
    prefs.category,
    prefs.genreId,
    prefs.sortBy,
    prefs.minRating,
    langQueryParam,
  ]);
  useEffect(() => {
    if (filtersOpen && filterRef.current)
      setGamepadFocus(filterRef.current, { scroll: false });
  }, [filtersOpen]);

  const lookup = (el) => {
    const key = el.getAttribute?.("data-card-key");
    if (!key) return null;
    const shelf = el.closest("[data-shelf-id]")?.getAttribute("data-shelf-id");
    const items = (shelf && shelfItems.current[shelf]) || discoverItems;
    const index = Array.prototype.indexOf.call(el.parentNode.children, el);
    const typed = (i) => `${i.media_type === "tv" ? "tv" : "movie"}_${i.id}`;
    return items[index] && typed(items[index]) === key
      ? items[index]
      : items.find((i) => typed(i) === key) || null;
  };
  const progressOf = (item) =>
    progress[
      item.media_type !== "tv"
        ? `movie_${item.id}`
        : `tv_${item.id}_s${item.season}e${item.episode}`
    ] || 0;
  const ambientItems = useMemo(() => {
    const seen = new Set();
    return [...heroSlides, ...(pool || [])]
      .filter(
        (x) =>
          x.backdrop_path &&
          !itemRestricted(x) &&
          !seen.has(x.id) &&
          seen.add(x.id),
      )
      .slice(0, 20);
  }, [heroSlides, pool, itemRestricted]);

  const isLandscape = prefs.cardStyle === "landscape";

  const renderShelf = (key, title, items, forceLandscape = false) => {
    if (!items || items.length === 0) return null;
    shelfItems.current[key] = items;
    const useLandscape = forceLandscape || isLandscape;
    const isContinueShelf = key === "continue";
    // Same row styles as the website; its other two need a pointer or a page.
    const variant =
      !forceLandscape && ["spotlight", "mosaic", "filmstrip"].includes(rowStyle)
        ? rowStyle
        : null;
    const ranked = key === "trendingMovies" && !variant && !langBadgeLabel;
    return (
      <section key={key} data-shelf-id={key} className="tv-shelf">
        <div className="tv-shelf-header">
          <h2 className="tv-shelf-title">{title}</h2>
        </div>
        <div
          className={`tv-shelf-track${variant ? ` shelf-track--${variant}` : ""}${ranked ? " shelf-track--ranked" : ""}`}
        >
          {items.map((item, index) => {
            const type = item.media_type === "tv" ? "tv" : "movie";
            const pk =
              type === "movie"
                ? `movie_${item.id}`
                : item.season != null && item.episode != null
                  ? `tv_${item.id}_s${item.season}e${item.episode}`
                  : `tv_${item.id}`;
            const rk = `${type}_${item.id}`;
            const rd = ratingsMap[rk] || {};
            const r = getRating(item);
            return (
              <MediaCard
                key={`${pk}_${item.episode ?? ""}`}
                item={item}
                landscape={
                  variant
                    ? variant !== "spotlight" || index === 0
                    : useLandscape
                }
                isContinue={isContinueShelf}
                onClick={() => onSelect(item)}
                progress={progress[pk] || 0}
                watched={watched}
                onMarkWatched={onMarkWatched}
                onMarkUnwatched={onMarkUnwatched}
                ageRating={rd.cert || r.cert}
                restricted={rd.restricted ?? itemRestricted(item)}
              />
            );
          })}
        </div>
      </section>
    );
  };

  if (offline) {
    return (
      <div className="tv-offline fade-in">
        <div className="tv-glass-orb">
          <WifiOffIcon size={40} />
        </div>
        <div style={{ fontSize: 22, fontWeight: 700 }}>
          No Internet Connection
        </div>
        <div style={{ fontSize: 14, color: "var(--text3)" }}>
          Check your TV Wi-Fi or Ethernet connection to browse and stream.
        </div>
        <button className="btn btn-primary" onClick={onRetry}>
          Retry Connection
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="loader" style={{ minHeight: "75vh" }}>
        <div className="spinner" />
      </div>
    );
  }

  const langBadgeLabel =
    selectedLangs.length > 0
      ? selectedLangs
          .map(
            (c) =>
              PREFERRED_LANGUAGES.find((l) => l.code === c)?.label ||
              c.toUpperCase(),
          )
          .join(" · ")
      : null;

  // Same order and visibility settings as the website.
  const rows = {
    continue: () =>
      renderShelf("continue", "Continue Watching", inProgress, true),
    favoriteShows: () =>
      renderShelf("favoriteShows", "Favorite TV Shows", favoriteShowsEnriched),
    upcomingReleases: () =>
      renderShelf("upcomingReleases", "Upcoming Episodes", upcomingItems),
    trendingMovies: () =>
      renderShelf(
        "trendingMovies",
        langBadgeLabel
          ? `Trending Movies · ${langBadgeLabel}`
          : "Trending Movies",
        effectiveMovies.slice(0, 14),
      ),
    trendingTV: () =>
      renderShelf(
        "trendingTV",
        langBadgeLabel
          ? `Trending Series · ${langBadgeLabel}`
          : "Trending Series",
        effectiveTV.slice(0, 14),
      ),
    anime: () => renderShelf("anime", "Anime Spotlight", animeItems),
    latestMovies: () =>
      renderShelf(
        "latestMovies",
        langBadgeLabel ? `Latest Movies · ${langBadgeLabel}` : "Latest Movies",
        latestMovies,
      ),
    recommended: () =>
      renderShelf("recommended", "Recommended for You", recommendedItems),
    topRated: () =>
      renderShelf(
        "topRated",
        langBadgeLabel ? `Top Rated · ${langBadgeLabel}` : "Top Rated",
        effectiveTopRated,
      ),
  };
  const resultsTitle =
    [
      CATEGORIES.find((c) => c.id === prefs.category && c.id !== "all")?.label,
      GENRES.find((g) => g.id === prefs.genreId && g.id !== "all")?.label,
      SORTS.find(
        (o) => o.id === prefs.sortBy && o.id !== "popularity.desc",
      )?.label,
      langBadgeLabel,
    ]
      .filter(Boolean)
      .join(" · ") || "Results";
  const row = (id) => (layout.visible[id] ? rows[id]?.() : null);
  const continueFirst = layout.order[0] === "continue";

  return (
    <div className={`tv-home${gridMode ? " tv-home--grid" : ""}`}>
      <TvStage
        slides={heroSlides}
        lookup={lookup}
        progressOf={progressOf}
        isRestricted={itemRestricted}
        quiet={gridMode}
        active={active}
        autoCycle={prefs.heroAutoCycle}
        apiKey={apiKey}
        onSelect={onSelect}
        onFilters={() => setFiltersOpen(true)}
        filterLabel={langBadgeLabel || "Filters"}
      />
      <TvAmbient
        items={ambientItems}
        active={active && prefs.ambient}
        onSelect={onSelect}
      />

      <div className="tv-rows" ref={rowsRef} data-nav-zone="flow">
      {/* ── Filter bar ── */}
      {gridMode && (
      <div className="tv-filter-toggle-bar">
        <div className="tv-filter-toggle-left">
          <button
            ref={filterRef}
            className={`tv-chip${filtersOpen || isFiltered || selectedLangs.length > 0 ? " tv-chip--active" : ""}`}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <FilterIcon size={14} />
            <span>Filters {filtersOpen ? "▴" : "▾"}</span>
            {(isFiltered || selectedLangs.length > 0) && (
              <span className="tv-filter-badge">
                {[
                  prefs.category !== "all" ? prefs.category : null,
                  prefs.genreId !== "all"
                    ? GENRES.find((g) => g.id === prefs.genreId)?.label
                    : null,
                  prefs.sortBy !== "popularity.desc"
                    ? SORTS.find((s) => s.id === prefs.sortBy)?.label
                    : null,
                  prefs.minRating > 0 ? `${prefs.minRating}+ ★` : null,
                  langBadgeLabel,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </button>

          {(isFiltered || selectedLangs.length > 0) && (
            <button
              className="tv-chip tv-chip--reset"
              onClick={() =>
                setFilter({
                  category: "all",
                  genreId: "all",
                  sortBy: "popularity.desc",
                  minRating: 0,
                  preferredLanguages: [],
                })
              }
            >
              <CloseIcon size={13} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <button className="tv-chip tv-chip--prefs" onClick={onOpenPrefs}>
          <SlidersIcon size={15} />
          <span>Customize UI</span>
        </button>
      </div>
      )}

      {/* ── Smart Filter, Multi-Language & Preferences Panel (expanded on click) ── */}
      {filtersOpen && (
        <section className="tv-filter-shell">
          <div className="tv-filter-row">
            <div className="tv-filter-group">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  className={`tv-chip${prefs.category === c.id ? " tv-chip--active" : ""}`}
                  onClick={() => setFilter({ category: c.id })}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="tv-filter-divider" />

            <div className="tv-filter-group">
              {SORTS.map((s) => (
                <button
                  key={s.id}
                  className={`tv-chip${prefs.sortBy === s.id ? " tv-chip--active" : ""}`}
                  onClick={() => setFilter({ sortBy: s.id })}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="tv-filter-divider" />

            <div className="tv-filter-group">
              {RATINGS.map((r) => (
                <button
                  key={r.value}
                  className={`tv-chip${prefs.minRating === r.value ? " tv-chip--active" : ""}`}
                  onClick={() => setFilter({ minRating: r.value })}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* Multi-select Content Language Filter */}
          <div className="tv-genre-row">
            <button
              className={`tv-genre-pill${selectedLangs.length === 0 ? " tv-genre-pill--active" : ""}`}
              onClick={() => setFilter({ preferredLanguages: [] })}
            >
              All Languages
            </button>
            {PREFERRED_LANGUAGES.map((lang) => {
              const active = selectedLangs.includes(lang.code);
              return (
                <button
                  key={lang.code}
                  className={`tv-genre-pill${active ? " tv-genre-pill--active" : ""}`}
                  onClick={() => toggleLanguage(lang.code)}
                >
                  {active && <CheckIcon size={12} />}
                  <span>{lang.label}</span>
                </button>
              );
            })}
          </div>

          {/* Genre Filter */}
          <div className="tv-genre-row">
            {GENRES.map((g) => (
              <button
                key={g.id}
                className={`tv-genre-pill${prefs.genreId === g.id ? " tv-genre-pill--active" : ""}`}
                onClick={() => setFilter({ genreId: g.id })}
              >
                {g.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ── Filtered Discover Grid OR Curated TV Shelves ── */}
      {isFiltered ? (
        <section className="tv-shelf">
          <div className="tv-shelf-header">
            <h2 className="tv-shelf-title">
              {resultsTitle}
            </h2>
            {!discoverLoading && (
              <span className="tv-shelf-count">
                {discoverTotalResults > discoverItems.length
                  ? `${discoverItems.length} of ${discoverTotalResults.toLocaleString()} titles`
                  : `${discoverItems.length} titles`}
              </span>
            )}
          </div>
          {discoverLoading ? (
            <div className="loader" style={{ minHeight: "35vh" }}>
              <div className="spinner" />
            </div>
          ) : discoverItems.length === 0 ? (
            <div className="tv-empty-filter">
              No titles match those filters. Try adding another language,
              lowering the minimum rating, or resetting filters.
            </div>
          ) : (
            <>
              <div
                className={`cards-grid${isLandscape ? " cards-grid--landscape" : ""}`}
              >
                {discoverItems.map((item) => {
                  const type = item.media_type === "tv" ? "tv" : "movie";
                  const rk = `${type}_${item.id}`;
                  const rd = ratingsMap[rk] || {};
                  return (
                    <MediaCard
                      key={rk}
                      item={item}
                      landscape={isLandscape}
                      onClick={() => onSelect(item)}
                      progress={0}
                      watched={watched}
                      onMarkWatched={onMarkWatched}
                      onMarkUnwatched={onMarkUnwatched}
                      ageRating={rd.cert}
                      restricted={rd.restricted}
                    />
                  );
                })}
              </div>
              {discoverHasMore && (
                <div
                  ref={discoverSentinelRef}
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    padding: "20px 0 8px",
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={discoverLoadingMore}
                    onClick={loadMoreDiscover}
                  >
                    {discoverLoadingMore
                      ? "Loading more..."
                      : "Load More Results"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <div className="tv-shelves">
          {continueFirst && row("continue")}
          <ToolTiles
            tonight={tonight}
            onSurprise={() => {
              if (pool.length)
                onSelect(pool[Math.floor(Math.random() * pool.length)]);
            }}
            onSelect={onSelect}
            onFilter={(patch) => {
              setFilter(patch);
            }}
            onLibrary={() => onNavigate("history")}
            onPersonalize={onOpenPrefs}
          />
          {layout.order.slice(continueFirst ? 1 : 0).map(row)}
        </div>
      )}
      </div>
    </div>
  );
}
