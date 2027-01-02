import { useState, useEffect, useRef, useCallback } from "react";
import { tmdbFetch } from "./api";
import { fetchFreudxCatalog } from "./freudx";
import { fetchKpmCatalog } from "./kpm";

export const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "movie", label: "Movies" },
  { id: "tv", label: "Series" },
  { id: "anime", label: "Anime" },
  { id: "cc", label: "CC" },
];

export const GENRES = [
  { id: "all", label: "All Genres" },
  { id: "28", label: "Action", tvId: "10759" },
  { id: "12", label: "Adventure", tvId: "10759" },
  { id: "16", label: "Animation" },
  { id: "35", label: "Comedy" },
  { id: "80", label: "Crime" },
  { id: "18", label: "Drama" },
  { id: "14", label: "Fantasy", tvId: "10765" },
  { id: "27", label: "Horror" },
  { id: "9648", label: "Mystery" },
  { id: "10749", label: "Romance" },
  { id: "878", label: "Sci-Fi", tvId: "10765" },
  { id: "53", label: "Thriller" },
  { id: "cc", label: "CC" },
];

export const SORTS = [
  { id: "popularity.desc", label: "Popular" },
  { id: "vote_average.desc", label: "Top Rated" },
  {
    id: "primary_release_date.desc",
    tvSort: "first_air_date.desc",
    label: "Newest",
  },
];

export const RATINGS = [
  { value: 0, label: "All ★" },
  { value: 6, label: "6.0+" },
  { value: 7, label: "7.0+" },
  { value: 8, label: "8.0+" },
];

// TMDB keywords: 281741=nudity, 256466=erotic, 298666=erotic romance, 155477=softcore
const CC_KEYWORDS = "281741|256466|298666|155477";

/**
 * Fetches one paginated page of TMDB Discover results for active filters across
 * Web, iOS, Android Mobile, and Android TV without truncating results.
 */
export async function fetchDiscoverPage({
  apiKey,
  category,
  genreId,
  sortBy,
  minRating,
  langQueryParam,
  pageNum,
  itemRestricted,
}) {
  const genreObj = GENRES.find((g) => g.id === genreId);
  const isCc = genreId === "cc" || category === "cc";
  if (isCc) {
    try {
      const [fxRes, kpmRes] = await Promise.allSettled([
        fetchFreudxCatalog(pageNum),
        fetchKpmCatalog(pageNum),
      ]);
      const fx = fxRes.status === "fulfilled" ? fxRes.value : [];
      const kpm = kpmRes.status === "fulfilled" ? kpmRes.value : [];
      const combined = [];
      const maxLen = Math.max(fx.length, kpm.length);
      for (let i = 0; i < maxLen; i++) {
        if (kpm[i]) combined.push(kpm[i]);
        if (fx[i]) combined.push(fx[i]);
      }
      if (combined.length > 0) {
        return {
          items: itemRestricted
            ? combined.filter((item) => !itemRestricted(item))
            : combined,
          hasMore: fx.length >= 12 || kpm.length >= 12,
          totalResults: combined.length,
        };
      }
    } catch {
      // fall through to TMDB CC fallback if both are unreachable
    }
  }
  const sortObj = SORTS.find((s) => s.id === sortBy) || SORTS[0];
  const minVotes = isCc
    ? sortBy === "vote_average.desc"
      ? 50
      : 10
    : sortBy === "vote_average.desc"
      ? 150
      : 25;
  const ratingParam = minRating > 0 ? `&vote_average.gte=${minRating}` : "";

  const buildMovieQueries = () => {
    const lang =
      category === "anime" ? "&with_original_language=ja" : langQueryParam;
    if (isCc) {
      const animeGenre = category === "anime" ? "&with_genres=16" : "";
      return [
        `/discover/movie?include_adult=true&certification_country=US&certification=NC-17&sort_by=${sortObj.id}&vote_count.gte=${minVotes}${ratingParam}${animeGenre}${lang}&page=${pageNum}`,
        `/discover/movie?include_adult=true&with_keywords=${CC_KEYWORDS}&sort_by=${sortObj.id}&vote_count.gte=${minVotes}${ratingParam}${animeGenre}${lang}&page=${pageNum}`,
      ];
    }
    const g =
      category === "anime"
        ? genreObj && genreObj.id !== "all" && genreObj.id !== "16"
          ? `16,${genreObj.id}`
          : "16"
        : genreObj && genreObj.id !== "all"
          ? genreObj.id
          : "";
    const gParam = g ? `&with_genres=${g}` : "";
    return [
      `/discover/movie?sort_by=${sortObj.id}&vote_count.gte=${minVotes}${ratingParam}${gParam}${lang}&page=${pageNum}`,
    ];
  };

  const buildTvQuery = () => {
    const gId = genreObj ? genreObj.tvId || genreObj.id : "all";
    const lang =
      category === "anime" ? "&with_original_language=ja" : langQueryParam;
    const tvSort = sortObj.tvSort || sortObj.id;
    if (isCc) {
      const animeGenre = category === "anime" ? "&with_genres=16" : "";
      return `/discover/tv?include_adult=true&with_keywords=${CC_KEYWORDS}&sort_by=${tvSort}&vote_count.gte=${minVotes}${ratingParam}${animeGenre}${lang}&page=${pageNum}`;
    }
    const g =
      category === "anime"
        ? gId !== "all" && gId !== "16"
          ? `16,${gId}`
          : "16"
        : gId !== "all"
          ? gId
          : "";
    const gParam = g ? `&with_genres=${g}` : "";
    return `/discover/tv?sort_by=${tvSort}&vote_count.gte=${minVotes}${ratingParam}${gParam}${lang}&page=${pageNum}`;
  };

  const movieReqs = () =>
    buildMovieQueries().map((q) =>
      tmdbFetch(q, apiKey).then((d) => ({
        items: (d.results || []).map((i) => ({ ...i, media_type: "movie" })),
        totalPages: Math.min(d.total_pages || 1, 500),
        totalResults: d.total_results || 0,
      })),
    );
  const tvReq = () =>
    tmdbFetch(buildTvQuery(), apiKey).then((d) => ({
      items: (d.results || []).map((i) => ({ ...i, media_type: "tv" })),
      totalPages: Math.min(d.total_pages || 1, 500),
      totalResults: d.total_results || 0,
    }));

  const reqs =
    category === "movie"
      ? movieReqs()
      : category === "tv"
        ? [tvReq()]
        : [...movieReqs(), tvReq()];

  const pages = await Promise.all(reqs);
  const arrays = pages.map((p) => p.items);
  const merged = [];
  const seen = new Set();
  const max = Math.max(...arrays.map((a) => a.length), 0);
  for (let i = 0; i < max; i++) {
    for (const arr of arrays) {
      const item = arr[i];
      if (!item) continue;
      const k = `${item.media_type}_${item.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(item);
    }
  }
  const hasMore = pages.some((p) => pageNum < p.totalPages);
  const totalResults = pages.reduce((acc, p) => Math.max(acc, p.totalResults), 0);
  return {
    items: itemRestricted ? merged.filter((item) => !itemRestricted(item)) : merged,
    hasMore,
    totalResults,
  };
}

/**
 * Shared React hook managing uncapped paginated TMDB Discover results.
 */
export function useDiscoverResults({
  apiKey,
  offline,
  prefs,
  langQueryParam,
  itemRestricted,
}) {
  const isFiltered =
    prefs.category !== "all" ||
    prefs.genreId !== "all" ||
    prefs.sortBy !== "popularity.desc" ||
    prefs.minRating > 0;

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalResults, setTotalResults] = useState(0);
  const sentinelRef = useRef(null);
  const genRef = useRef(0);

  const loadPage = useCallback(
    (pageNum) =>
      fetchDiscoverPage({
        apiKey,
        category: prefs.category,
        genreId: prefs.genreId,
        sortBy: prefs.sortBy,
        minRating: prefs.minRating,
        langQueryParam,
        pageNum,
        itemRestricted,
      }),
    [
      apiKey,
      prefs.category,
      prefs.genreId,
      prefs.sortBy,
      prefs.minRating,
      langQueryParam,
      itemRestricted,
    ],
  );

  useEffect(() => {
    const gen = ++genRef.current;
    const isCcMode = prefs.category === "cc" || prefs.genreId === "cc";
    if ((!apiKey && !isCcMode) || offline || !isFiltered) {
      setItems([]);
      setPage(1);
      setHasMore(false);
      setTotalResults(0);
      setLoading(false);
      setLoadingMore(false);
      return;
    }
    setLoading(true);
    setLoadingMore(false);
    setPage(1);

    loadPage(1)
      .then((res) => {
        if (genRef.current !== gen) return;
        setItems(res.items);
        setHasMore(res.hasMore);
        setTotalResults(res.totalResults);
      })
      .catch(() => {
        if (genRef.current !== gen) return;
        setItems([]);
        setHasMore(false);
        setTotalResults(0);
      })
      .finally(() => {
        if (genRef.current === gen) setLoading(false);
      });
  }, [apiKey, offline, isFiltered, loadPage]);

  const loadMore = useCallback(() => {
    if (!apiKey || offline || !isFiltered || loading || loadingMore || !hasMore) {
      return;
    }
    const gen = genRef.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    loadPage(nextPage)
      .then((res) => {
        if (genRef.current !== gen) return;
        setItems((prev) => {
          const seen = new Set(prev.map((i) => `${i.media_type}_${i.id}`));
          const added = res.items.filter((i) => {
            const k = `${i.media_type}_${i.id}`;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          return added.length > 0 ? [...prev, ...added] : prev;
        });
        setPage(nextPage);
        setHasMore(res.hasMore);
      })
      .catch(() => {})
      .finally(() => {
        if (genRef.current === gen) setLoadingMore(false);
      });
  }, [apiKey, offline, isFiltered, loading, loadingMore, hasMore, page, loadPage]);

  useEffect(() => {
    if (!isFiltered || !hasMore || loading) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: "320px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [isFiltered, hasMore, loading, loadMore]);

  return {
    isFiltered,
    items,
    loading,
    loadingMore,
    hasMore,
    totalResults,
    loadMore,
    sentinelRef,
  };
}
