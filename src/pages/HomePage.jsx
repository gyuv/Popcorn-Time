import { useState, useEffect, useMemo, useCallback } from "react";
import MediaCard from "../components/MediaCard";
import TrendingCarousel from "../components/TrendingCarousel";
import TvHomeView from "../components/TvHomeView";
import HomeHero from "../components/home/HomeHero";
import ToolTiles from "../components/home/ToolTiles";
import FilterBar from "../components/home/FilterBar";
import Shelf from "../components/home/Shelf";
import { WifiOffIcon, PhoneInstallIcon } from "../components/Icons";
import { tmdbFetch } from "../utils/api";
import { useRatings, getRatingForItem } from "../utils/useRatings";
import { isRestricted } from "../utils/ageRating";
import { storage } from "../utils/storage";
import { SETTINGS_SAVED_EVENT } from "../utils/useAutoSave";
import { loadHomeLayout, loadHomeViewMode } from "../utils/homeLayout";
import {
  isAndroidTv,
  isWebApp,
  isIosDevice,
  isIosStandalone,
} from "../utils/platform";
import {
  PREFERRED_LANGUAGES,
  loadTvPrefs,
  saveTvPrefs,
} from "../utils/tvPrefs";
import { CATEGORIES, GENRES, SORTS, useDiscoverResults } from "../utils/discover";

/**
 * Extract up to `count` unique, recently watched items from the user's
 * history (within the last 30 days).  Returns newest-first and dedupes
 * by TMDB id + media_type so we don't fire duplicate API calls.
 */
function getRecentHistoryItems(history, count = 5) {
  if (!history || history.length === 0) return [];
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = history
    .filter((h) => h.watchedAt && h.watchedAt > thirtyDaysAgo)
    .sort((a, b) => b.watchedAt - a.watchedAt);

  const seen = new Set();
  const unique = [];
  for (const item of recent) {
    const key = `${item.media_type || "movie"}_${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= count) break;
  }
  return unique;
}

/** Stable "pick of the day": changes at midnight, never mid-session. */
function pickTonight(pool, history) {
  const seen = new Set((history || []).map((h) => `${h.media_type}_${h.id}`));
  const good = pool.filter(
    (i) => i.vote_average >= 7 && !seen.has(`${i.media_type}_${i.id}`),
  );
  if (good.length === 0) return null;
  const now = new Date();
  const day = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5,
  );
  return good[day % good.length];
}

export default function HomePage({
  active = true,
  onNavigate,
  onSearch,
  trending,
  trendingTV,
  loading,
  onSelect,
  progress,
  inProgress,
  offline,
  onRetry,
  watched,
  onMarkWatched,
  onMarkUnwatched,
  history,
  saved,
  favorites,
  onToggleFavorite,
  apiKey,
  onOpenPrefs,
  onOpenIosGuide,
}) {
  const [recommendedItems, setRecommendedItems] = useState([]);
  const [topRatedItems, setTopRatedItems] = useState([]);
  const [latestMovies, setLatestMovies] = useState([]);
  const [tvPrefs, setTvPrefs] = useState(loadTvPrefs);
  const [langMovies, setLangMovies] = useState(null);
  const [langTV, setLangTV] = useState(null);
  const [langTopRated, setLangTopRated] = useState(null);
  const [tmdbLangTick, setTmdbLangTick] = useState(0);

  useEffect(() => {
    const onPrefs = (e) => setTvPrefs(e.detail || loadTvPrefs());
    const onMetaLang = () => setTmdbLangTick((t) => t + 1);
    window.addEventListener("popcorntime:tv-prefs-changed", onPrefs);
    window.addEventListener("streambert:tmdb-lang-changed", onMetaLang);
    return () => {
      window.removeEventListener("popcorntime:tv-prefs-changed", onPrefs);
      window.removeEventListener("streambert:tmdb-lang-changed", onMetaLang);
    };
  }, []);

  const selectedLangs = tvPrefs.preferredLanguages || [];
  const togglePrefLang = useCallback((code) => {
    const cur = loadTvPrefs();
    const list = cur.preferredLanguages || [];
    const nextLangs = list.includes(code)
      ? list.filter((c) => c !== code)
      : [...list, code];
    const next = { ...cur, preferredLanguages: nextLangs };
    setTvPrefs(next);
    saveTvPrefs(next);
  }, []);
  const clearPrefLangs = useCallback(() => {
    const cur = loadTvPrefs();
    const next = { ...cur, preferredLanguages: [] };
    setTvPrefs(next);
    saveTvPrefs(next);
  }, []);
  const updateFilterPrefs = useCallback((patch) => {
    const cur = loadTvPrefs();
    const next = { ...cur, ...patch };
    setTvPrefs(next);
    saveTvPrefs(next);
  }, []);
  const langQueryParam = useMemo(
    () =>
      selectedLangs.length > 0
        ? `&with_original_language=${selectedLangs.join("|")}`
        : "",
    [selectedLangs],
  );
  const langBadgeLabel = useMemo(() => {
    if (selectedLangs.length === 0) return "";
    return selectedLangs
      .map((c) => PREFERRED_LANGUAGES.find((l) => l.code === c)?.label || c)
      .join(" · ");
  }, [selectedLangs]);

  // Home stays mounted behind Settings, so layout changes are applied live.
  const [layout, setLayout] = useState(loadHomeLayout);
  const [viewMode, setViewMode] = useState(loadHomeViewMode);
  useEffect(() => {
    const onSaved = () => {
      setLayout(loadHomeLayout());
      setViewMode(loadHomeViewMode());
    };
    window.addEventListener(SETTINGS_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(SETTINGS_SAVED_EVENT, onSaved);
  }, []);
  const { order: rowOrder, visible: rowVisible } = layout;

  const [iosBannerDismissed, setIosBannerDismissed] = useState(
    () => !!storage.get("iosBannerDismissed"),
  );
  const showIosInstallBanner =
    isWebApp() &&
    isIosDevice() &&
    !isIosStandalone() &&
    !iosBannerDismissed &&
    !!onOpenIosGuide;

  // Fetch language-specific shelves whenever preferred content languages are active
  useEffect(() => {
    if (!apiKey || offline || selectedLangs.length === 0) {
      setLangMovies(null);
      setLangTV(null);
      setLangTopRated(null);
      return;
    }
    let cancelled = false;
    const langParam = `&with_original_language=${selectedLangs.join("|")}`;
    Promise.all([
      tmdbFetch(
        `/discover/movie?sort_by=popularity.desc&vote_count.gte=20${langParam}&page=1`,
        apiKey,
      ).then((d) => (d.results || []).map((i) => ({ ...i, media_type: "movie" }))),
      tmdbFetch(
        `/discover/tv?sort_by=popularity.desc&vote_count.gte=15${langParam}&page=1`,
        apiKey,
      ).then((d) => (d.results || []).map((i) => ({ ...i, media_type: "tv" }))),
      tmdbFetch(
        `/discover/movie?sort_by=vote_average.desc&vote_count.gte=100${langParam}&page=1`,
        apiKey,
      ).then((d) => (d.results || []).map((i) => ({ ...i, media_type: "movie" }))),
      tmdbFetch(
        `/discover/tv?sort_by=vote_average.desc&vote_count.gte=50${langParam}&page=1`,
        apiKey,
      ).then((d) => (d.results || []).map((i) => ({ ...i, media_type: "tv" }))),
    ])
      .then(([movies, tv, topM, topT]) => {
        if (cancelled) return;
        const mergedTop = [];
        const max = Math.max(topM.length, topT.length);
        for (let i = 0; i < Math.min(max, 10); i++) {
          if (topM[i]) mergedTop.push(topM[i]);
          if (topT[i]) mergedTop.push(topT[i]);
        }
        setLangMovies(movies);
        setLangTV(tv);
        setLangTopRated(mergedTop);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiKey, offline, selectedLangs.join("|"), tmdbLangTick]);

  // Stable pre-built item arrays for carousels
  const trendingMovieItems = useMemo(
    () =>
      selectedLangs.length > 0 && langMovies
        ? langMovies.slice(0, 14)
        : trending.slice(0, 10).map((i) => ({ ...i, media_type: "movie" })),
    [selectedLangs.length, langMovies, trending],
  );
  const trendingTVItems = useMemo(
    () =>
      selectedLangs.length > 0 && langTV
        ? langTV.slice(0, 14)
        : trendingTV.slice(0, 10).map((i) => ({ ...i, media_type: "tv" })),
    [selectedLangs.length, langTV, trendingTV],
  );
  const effectiveTopRatedItems = useMemo(
    () =>
      selectedLangs.length > 0 && langTopRated ? langTopRated : topRatedItems,
    [selectedLangs.length, langTopRated, topRatedItems],
  );
  // Fetch Latest Movies (respects selected content languages and metadata language)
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
  }, [apiKey, offline, selectedLangs.join("|"), tmdbLangTick]);

  // All items for batch ratings fetch
  const allItems = useMemo(
    () => [
      ...inProgress,
      ...latestMovies,
      ...trendingMovieItems,
      ...trendingTVItems,
      ...recommendedItems,
      ...effectiveTopRatedItems,
    ],
    [
      inProgress,
      latestMovies,
      trendingMovieItems,
      trendingTVItems,
      recommendedItems,
      effectiveTopRatedItems,
    ],
  );

  const { ratingsMap, ageLimitSetting } = useRatings(allItems);

  const getRating = useCallback(
    (item) => getRatingForItem(item, ratingsMap),
    [ratingsMap],
  );
  const itemRestricted = useCallback(
    (item) =>
      isRestricted(getRatingForItem(item, ratingsMap).minAge, ageLimitSetting),
    [ratingsMap, ageLimitSetting],
  );

  // Enrich ratingsMap with restricted flag for carousels
  const enrichedRatingsMap = useMemo(() => {
    const out = {};
    for (const [k, v] of Object.entries(ratingsMap)) {
      out[k] = { ...v, restricted: isRestricted(v.minAge, ageLimitSetting) };
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratingsMap, ageLimitSetting]);

  const filteredLatestMovies = useMemo(
    () => latestMovies.filter((item) => !itemRestricted(item)),
    [latestMovies, itemRestricted],
  );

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
    prefs: tvPrefs,
    langQueryParam,
    itemRestricted,
  });

  // Filter recommended items that exceed age limit setting, and prioritize preferred languages
  const filteredRecommendedItems = useMemo(() => {
    const allowed = recommendedItems.filter((item) => !itemRestricted(item));
    if (selectedLangs.length === 0) return allowed;
    const prefSet = new Set(selectedLangs);
    return [...allowed].sort(
      (a, b) =>
        (prefSet.has(b.original_language) ? 1 : 0) -
        (prefSet.has(a.original_language) ? 1 : 0),
    );
  }, [recommendedItems, itemRestricted, selectedLangs]);

  // Featured slides: alternate movies and series, skipping age-restricted titles
  const heroSlides = useMemo(() => {
    const out = [];
    for (let i = 0; i < 3; i++) {
      if (trendingMovieItems[i]) out.push(trendingMovieItems[i]);
      if (trendingTVItems[i]) out.push(trendingTVItems[i]);
    }
    return out.filter((i) => i.backdrop_path && !itemRestricted(i));
  }, [trendingMovieItems, trendingTVItems, itemRestricted]);

  const pool = useMemo(
    () =>
      [...trendingMovieItems, ...trendingTVItems, ...effectiveTopRatedItems].filter(
        (i) => !itemRestricted(i),
      ),
    [trendingMovieItems, trendingTVItems, effectiveTopRatedItems, itemRestricted],
  );
  const tonight = useMemo(() => pickTonight(pool, history), [pool, history]);

  // Jumping into (or out of) a filtered view starts at the top of the page.
  const applyFilters = (patch) => {
    updateFilterPrefs(patch);
    if (!isFiltered) document.querySelector(".main")?.scrollTo?.(0, 0);
  };

  // Fetch personalised recommendations from multiple recent history items
  useEffect(() => {
    if (!apiKey || offline || !history || history.length === 0) return;
    const sources = getRecentHistoryItems(history, 5);
    if (sources.length === 0) return;

    const controller = new AbortController();

    // Build a Set of already-watched TMDB ids for dedup
    const watchedIds = new Set(
      (history || []).map((h) => `${h.media_type || "movie"}_${h.id}`),
    );

    // For each source, try /recommendations first, fall back to /similar
    const fetches = sources.map((source) => {
      const type = source.media_type === "tv" ? "tv" : "movie";
      return tmdbFetch(`/${type}/${source.id}/recommendations`, apiKey, {
        signal: controller.signal,
      })
        .then((data) => {
          const results = (data.results || []).map((i) => ({
            ...i,
            media_type: type,
          }));
          if (results.length > 0) return results;
          // Fall back to /similar if /recommendations returned nothing
          return tmdbFetch(`/${type}/${source.id}/similar`, apiKey, {
            signal: controller.signal,
          }).then((d) =>
            (d.results || []).map((i) => ({ ...i, media_type: type })),
          );
        })
        .catch(() => []);
    });

    Promise.all(fetches)
      .then((arrays) => {
        // Interleave results from each source for variety
        const merged = [];
        const maxLen = Math.max(...arrays.map((a) => a.length));
        for (let i = 0; i < maxLen; i++) {
          for (const arr of arrays) {
            if (arr[i]) merged.push(arr[i]);
          }
        }

        // Deduplicate and filter out already-watched items
        const seen = new Set();
        const deduped = merged.filter((item) => {
          const key = `${item.media_type}_${item.id}`;
          if (seen.has(key) || watchedIds.has(key)) return false;
          seen.add(key);
          return true;
        });

        setRecommendedItems(deduped.slice(0, 20));
      })
      .catch((e) => {
        if (e.name !== "AbortError")
          console.warn("Recommendations fetch failed", e);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, offline, history?.length, tmdbLangTick]);

  // Fetch top rated movies + TV, merge and shuffle
  useEffect(() => {
    if (!apiKey || offline) return;
    const controller = new AbortController();
    Promise.all([
      tmdbFetch("/movie/top_rated?page=1", apiKey, {
        signal: controller.signal,
      }),
      tmdbFetch("/tv/top_rated?page=1", apiKey, { signal: controller.signal }),
    ])
      .then(([moviesData, tvData]) => {
        const movies = (moviesData.results || [])
          .slice(0, 8)
          .map((i) => ({ ...i, media_type: "movie" }));
        const tv = (tvData.results || [])
          .slice(0, 8)
          .map((i) => ({ ...i, media_type: "tv" }));
        // Interleave movies and TV for variety
        const merged = [];
        const max = Math.max(movies.length, tv.length);
        for (let i = 0; i < max; i++) {
          if (movies[i]) merged.push(movies[i]);
          if (tv[i]) merged.push(tv[i]);
        }
        setTopRatedItems(merged);
      })
      .catch((e) => {
        if (e.name !== "AbortError") console.warn("Top rated fetch failed", e);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, offline, tmdbLangTick]);

  if (isAndroidTv()) {
    return (
      <TvHomeView
        key={tmdbLangTick} // refetch every row in the new language
        layout={layout}
        trending={trending}
        trendingTV={trendingTV}
        loading={loading}
        offline={offline}
        onRetry={onRetry}
        onSelect={onSelect}
        progress={progress}
        inProgress={inProgress}
        watched={watched}
        onMarkWatched={onMarkWatched}
        onMarkUnwatched={onMarkUnwatched}
        recommendedItems={filteredRecommendedItems}
        topRatedItems={topRatedItems}
        ratingsMap={enrichedRatingsMap}
        getRating={getRating}
        itemRestricted={itemRestricted}
        saved={saved}
        favorites={favorites}
        onToggleFavorite={onToggleFavorite}
        apiKey={apiKey}
        onOpenPrefs={onOpenPrefs}
        tonight={tonight}
        pool={pool}
        rowStyle={viewMode}
        onNavigate={onNavigate}
        active={active}
      />
    );
  }

  const cardFor = (item, extra) => {
    const rk = `${item.media_type === "tv" ? "tv" : "movie"}_${item.id}`;
    const rd = enrichedRatingsMap[rk] || {};
    return (
      <MediaCard
        key={rk}
        item={item}
        onClick={() => onSelect(item)}
        progress={0}
        watched={watched}
        onMarkWatched={onMarkWatched}
        onMarkUnwatched={onMarkUnwatched}
        ageRating={rd.cert}
        restricted={rd.restricted}
        {...extra}
      />
    );
  };

  const renderRow = (key, title, items, { ranked = false } = {}) => {
    if (!items || items.length === 0) return null;
    if (viewMode === "carousel")
      return (
        <TrendingCarousel
          key={key}
          items={items}
          title={title}
          onSelect={onSelect}
          ratingsMap={enrichedRatingsMap}
        />
      );
    if (viewMode === "list")
      return (
        <section key={key} className="shelf">
          <div className="shelf-head">
            <h3 className="shelf-title">{title}</h3>
          </div>
          <div className="cards-grid">{items.map((i) => cardFor(i))}</div>
        </section>
      );
    return (
      <Shelf
        key={key}
        id={key}
        title={title}
        ranked={ranked && viewMode === "shelf"}
        variant={viewMode === "shelf" ? null : viewMode}
      >
        {items.map((item, index) =>
          cardFor(item, {
            // Scenes instead of posters; Spotlight only enlarges its first title.
            landscape:
              viewMode === "mosaic" ||
              viewMode === "filmstrip" ||
              (viewMode === "spotlight" && index === 0),
          }),
        )}
      </Shelf>
    );
  };

  const renderContinue = () => {
    if (inProgress.length === 0) return null;
    const grid = viewMode === "list";
    const cards = inProgress.map((item) => {
      const pk =
        item.media_type === "movie"
          ? `movie_${item.id}`
          : `tv_${item.id}_s${item.season}e${item.episode}`;
      return cardFor(item, {
        landscape: !grid,
        isContinue: true,
        progress: progress[pk] || 0,
        ageRating: getRating(item).cert,
        restricted: itemRestricted(item),
      });
    });
    return grid ? (
      <section key="continue" className="shelf">
        <div className="shelf-head">
          <h3 className="shelf-title">Continue Watching</h3>
        </div>
        <div className="cards-grid">{cards}</div>
      </section>
    ) : (
      <Shelf key="continue" id="continue" title="Continue Watching" wide>
        {cards}
      </Shelf>
    );
  };

  const rows = {
    continue: renderContinue,
    latestMovies: () =>
      renderRow(
        "latestMovies",
        langBadgeLabel ? `Latest Movies · ${langBadgeLabel}` : "Latest Movies",
        filteredLatestMovies,
      ),
    recommended: () =>
      renderRow("recommended", "Recommended for You", filteredRecommendedItems),
    trendingMovies: () =>
      renderRow("trendingMovies", "Trending Movies", trendingMovieItems, {
        // Rank numerals only make sense for the real weekly chart.
        ranked: selectedLangs.length === 0,
      }),
    trendingTV: () => renderRow("trendingTV", "Trending Series", trendingTVItems),
    topRated: () => renderRow("topRated", "Top Rated", effectiveTopRatedItems),
  };

  const visibleRow = (id) => (rowVisible[id] ? rows[id]?.() : null);
  const ready = !offline && !loading;
  const showHero = ready && !isFiltered && heroSlides.length > 0;
  const genreLabel = GENRES.find((g) => g.id === tvPrefs.genreId)?.label;
  const categoryLabel = CATEGORIES.find((c) => c.id === tvPrefs.category)?.label;
  const browseTitle = !isFiltered
    ? "Browse"
    : tvPrefs.genreId !== "all"
      ? tvPrefs.category !== "all"
        ? `${genreLabel} ${categoryLabel}`
        : genreLabel
      : tvPrefs.category !== "all"
        ? categoryLabel
        : tvPrefs.sortBy !== "popularity.desc"
          ? SORTS.find((s) => s.id === tvPrefs.sortBy)?.label
          : "Results";

  return (
    <div className={`home${showHero ? "" : " home--flat"}`}>
      {/* ── Offline ── */}
      {offline && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "60vh",
            gap: 16,
            color: "var(--text2)",
          }}
        >
          <div className="tv-glass-orb">
            <WifiOffIcon size={40} />
          </div>
          <div style={{ fontSize: 20, fontWeight: 600, color: "var(--text)" }}>
            No internet connection
          </div>
          <div style={{ fontSize: 14, color: "var(--text3)" }}>
            Trending and search require an internet connection. Your downloads
            and library still work offline.
          </div>
          <button
            className="btn btn-primary"
            style={{ marginTop: 8 }}
            onClick={onRetry}
          >
            Retry
          </button>
        </div>
      )}

      {!offline && loading && <HomeSkeleton />}

      {showHero && (
        <HomeHero
          slides={heroSlides}
          active={active}
          autoCycle={tvPrefs.heroAutoCycle}
          apiKey={apiKey}
          onSelect={onSelect}
        />
      )}

      {/* ── iOS Web App Install Banner (iPhone / iPad Safari) ── */}
      {showIosInstallBanner && (
        <div className="ios-install-banner">
          <div className="ios-install-banner-left">
            <PhoneInstallIcon size={20} />
            <div>
              <div className="ios-install-banner-title">
                Install Popcorn-Time on iPhone / iPad
              </div>
              <div className="ios-install-banner-sub">
                Tap Share → Add to Home Screen in Safari for a full-screen app.
              </div>
            </div>
          </div>
          <div className="ios-install-banner-actions">
            <button className="btn btn-primary" onClick={onOpenIosGuide}>
              How to Install
            </button>
            <button
              className="btn btn-ghost"
              aria-label="Dismiss iOS install guide"
              onClick={() => {
                storage.set("iosBannerDismissed", true);
                setIosBannerDismissed(true);
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {ready && !isFiltered && (
        <>
          {/* Resuming comes before browsing, unless the row was moved down. */}
          {rowOrder[0] === "continue" && visibleRow("continue")}
          <ToolTiles
            tonight={tonight}
            onSurprise={() => {
              if (pool.length)
                onSelect(pool[Math.floor(Math.random() * pool.length)]);
            }}
            onSelect={onSelect}
            onFilter={applyFilters}
            onLibrary={() => onNavigate?.("history")}
            onPersonalize={() => onNavigate?.("settings", { section: "interface" })}
          />
        </>
      )}

      {ready && (
        <FilterBar
          title={browseTitle}
          count={
            isFiltered && !discoverLoading
              ? `${Math.max(discoverTotalResults, discoverItems.length).toLocaleString()} titles`
              : null
          }
          prefs={tvPrefs}
          languages={selectedLangs}
          onFilter={applyFilters}
          onToggleLanguage={togglePrefLang}
          onClearLanguages={clearPrefLangs}
          onSearch={onSearch}
        />
      )}

      {ready &&
        (isFiltered ? (
          <div className="browse-results">
            {discoverLoading ? (
              <CardSkeletons />
            ) : discoverItems.length === 0 ? (
              <div className="browse-empty">
                <h3>Nothing matches yet</h3>
                <p>
                  Try another language, a lower minimum rating, or reset the
                  filters.
                </p>
              </div>
            ) : (
              <>
                <div className="cards-grid">
                  {discoverItems.map((i) => cardFor(i))}
                </div>
                {discoverHasMore && (
                  <div ref={discoverSentinelRef} className="browse-more">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={discoverLoadingMore}
                      onClick={loadMoreDiscover}
                    >
                      {discoverLoadingMore ? "Loading more..." : "Load more"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          rowOrder
            .filter((id, i) => !(i === 0 && id === "continue"))
            .map(visibleRow)
        ))}
    </div>
  );
}

function CardSkeletons({ count = 12 }) {
  return (
    <div className="cards-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton skeleton-card" />
      ))}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <div className="skeleton skeleton-hero" />
      <div className="browse-results">
        <CardSkeletons count={6} />
      </div>
    </div>
  );
}
