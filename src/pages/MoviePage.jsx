import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  memo,
  useCallback,
  useMemo,
} from "react";
import {
  tmdbFetch,
  imgUrl,
  PLAYER_SOURCES,
  getSourceUrl,
  sourceSupportsProgress,
  sourceSkipsResetGuard,
  sourceProgressViaFrames,
  sourceIsAsync,
  sourceSupportsAnime,
  sourceIsAnimeCapable,
  getAnimeSourceUrl,
  fetchAnilistData,
  cleanAnilistDescription,
  isAnimeContent,
  ANIME_DEFAULT_SOURCE,
  NON_ANIME_DEFAULT_SOURCE,
  NEEDS_INTERCEPT,
  CLEAN_USER_AGENT,
  sourceUsesCleanUa,
  getNextNonAsyncSource,
  AFTERLIGHT_SERVERS,
} from "../utils/api";
import { fetchFreudxServers } from "../utils/freudx";
import { fetchKpmServers, searchKpmByTitle } from "../utils/kpm";
import {
  PlayIcon,
  BookmarkIcon,
  BookmarkFillIcon,
  BackIcon,
  StarIcon,
  FilmIcon,
  DownloadIcon,
  WatchedIcon,
  TrailerIcon,
  RatingShieldIcon,
  RatingLockIcon,
  SourceIcon,
  ShieldBlockIcon,
  PopOutIcon,
  CastIcon,
  LockIcon,
  CheckIcon,
  WarningIcon,
  HeartIcon,
  HeartFillIcon,
  ChevronRightIcon,
} from "../components/Icons";
import {
  readSavedResumeState,
  buildProgressQueryScript,
} from "../utils/playerResume";
import { usePlayerResume } from "../utils/usePlayerResume";
import DownloadModal from "../components/DownloadModal";
import TrailerModal from "../components/TrailerModal";
import AudioPrefButton, {
  getPreferredAudioLang,
} from "../components/AudioPrefButton";
import BlockedStatsModal from "../components/BlockedStatsModal";
import { useBlockedStats } from "../utils/useBlockedStats";
import MediaCard from "../components/MediaCard";
import {
  storage,
  STORAGE_KEYS,
  getFailoverSource,
  setFailoverSource,
  clearFailoverSource,
} from "../utils/storage";
import {
  fetchMovieRating,
  isRestricted,
  getAgeLimitSetting,
  getRatingCountry,
} from "../utils/ageRating";
import CastModal from "../components/CastModal";
import { useCredits } from "../utils/useCredits";
import {
  GAMEPAD_PLAYER_SCRIPT,
  GAMEPAD_EXIT_CHECK_JS,
  GAMEPAD_EXIT_RESET_JS,
  GAMEPAD_CLEANUP_JS,
} from "../utils/playerGamepadScript";
import { useSourceId } from "../utils/useSourceId";
import { setPlayerGamepadActive } from "../utils/gamepadPlayerState";
import HiAnimeLoader from "../components/HiAnimeLoader";
import { ServerBar, ServerFinderOverlay } from "../components/ServerFinder";
import { getRatingForItem } from "../utils/useRatings";
import { useServerFinder } from "../utils/useServerFinder";
import { serverLabel } from "../utils/serverFinder";
import EmbedWebview from "../components/EmbedWebview";
import { loadTvPrefs } from "../utils/tvPrefs";
import {
  ensureInitialFocus,
  getGamepadFocus,
  clearGamepadFocus,
} from "../utils/gamepadSpatialNav";
import {
  isAndroidApp,
  isAndroidMobile,
  isAndroidTv,
  isElectronDesktop,
  isWebApp,
} from "../utils/platform";

export default function MoviePage({
  item,
  apiKey,
  playerSettings,
  onSave,
  isSaved,
  onHistory,
  progress,
  saveProgress,
  onBack,
  onSettings,
  onDownloadStarted,
  watched,
  onMarkWatched,
  onMarkUnwatched,
  downloads,
  onGoToDownloads,
  onSelect,
  onToggleFavorite,
  isFavorite,
  onToast,
}) {
  const [details, setDetails] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [showDownload, setShowDownload] = useState(false);
  const [trailerKey, setTrailerKey] = useState(null);
  const [showTrailer, setShowTrailer] = useState(false);
  const [showCast, setShowCast] = useState(false);
  const credits = useCredits("movie", item.id, apiKey);

  const [m3u8Url, setM3u8Url] = useState(null);
  const [interceptedSubs, setInterceptedSubs] = useState([]);
  const [playerSource, setPlayerSource] = useState(
    () => {
    const saved = storage.get("playerSource");
    // KPM is an adult site: only ever used when picked for this title.
    return saved && saved !== "kpm" ? saved : NON_ANIME_DEFAULT_SOURCE;
  });

  // Accent colour + subtitle lang come from App-level state (via props),
  // so they are always fresh after Settings save without any extra storage reads.
  const playerAccentColor = playerSettings?.accentColor ?? null;
  const playerSubLang = playerSettings?.subtitleLang ?? null;
  const progressViaFrames = useMemo(
    () => sourceProgressViaFrames(playerSource),
    [playerSource],
  );
  const [showSourceMenu, setShowSourceMenu] = useState(false);
  const [dubMode, setDubMode] = useState(
    () => storage.get(STORAGE_KEYS.HIANIME_DUB_MODE) || "sub",
  );
  const [anilistData, setAnilistData] = useState(null);
  const [menuPos, setMenuPos] = useState(null);
  const sourceRef = useRef(null);
  const playerWrapRef = useRef(null);
  const webviewRef = useRef(null);
  // Always-current refs for interval callbacks, avoids stale closures without restarting the interval
  const saveProgressRef = useRef(saveProgress);
  saveProgressRef.current = saveProgress;
  const onMarkWatchedRef = useRef(onMarkWatched);
  onMarkWatchedRef.current = onMarkWatched;
  // HiAnime async URL resolution
  const [resolvedPlayerUrl, setResolvedPlayerUrl] = useState(null);
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [resolveError, setResolveError] = useState(null);
  // Refs mirror the above so the resolve-effect can guard without stale closures
  const resolvingUrlRef = useRef(false);
  const resolvedPlayerUrlRef = useRef(null);
  const [collection, setCollection] = useState(null); // { name, parts }
  // Webview loading overlay
  const [webviewLoading, setWebviewLoading] = useState(false);
  const [freudxServers, setFreudxServers] = useState([]);
  const [freudxServerIdx, setFreudxServerIdx] = useState(0);
  const [kpmServers, setKpmServers] = useState([]);
  const [kpmServerIdx, setKpmServerIdx] = useState(0);
  const [afterlightServer, setAfterlightServer] = useState(
    () => AFTERLIGHT_SERVERS[0].id,
  );
  const [showAfterlightMenu, setShowAfterlightMenu] = useState(false);
  const [afterlightMenuPos, setAfterlightMenuPos] = useState(null);
  const afterlightRef = useRef(null);

  // ID the selected source expects (TMDB id, or converted IMDb id)
  const srcId = useSourceId(playerSource, "movie", item.id, apiKey);
  // Re-show the loading overlay once a resolved IMDb id swaps in the real URL
  useEffect(() => {
    if (srcId.id && playing) setWebviewLoading(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcId.id]);
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  // pipOpen=true: main webview shows about:blank, pop-out window has the real player
  const [pipOpen, setPipOpen] = useState(false);
  const pipUrlRef = useRef(null); // URL to restore when pop-out closes
  const pipWebContentsIdRef = useRef(null); // cached WebContents ID of the pop-out window

  // Derived: detect anime before any effects so effects can use it
  const isAnime = useMemo(
    () => isAnimeContent(item, details),
    [item.id, details],
  );

  const [resumeSessionTarget, setResumeSessionTarget] = useState({
    savedSecs: 0,
    savedPct: 0,
  });

  // Direct (non-async) player URL. Anime-capable sources (Vidnest) use their
  // anime route (AniList id + episode 1 + sub/dub) when AniList data exists;
  // otherwise the regular TMDB movie route is used.
  const playerDirectUrl = useMemo(() => {
    if (item.isFreudx) {
      return freudxServers[freudxServerIdx]?.embedUrl || null;
    }
    if (item.isKpm || playerSource === "kpm") {
      return kpmServers[kpmServerIdx]?.embedUrl || null;
    }
    if (isAnime && sourceSupportsAnime(playerSource) && anilistData?.id) {
      const animeUrl = getAnimeSourceUrl(
        playerSource,
        anilistData.id,
        1,
        dubMode,
      );
      if (animeUrl) return animeUrl;
    }
    const extraParams = {
      ...(playerSource === "vidfast" && resumeSessionTarget.savedSecs > 5
        ? { startAt: resumeSessionTarget.savedSecs }
        : {}),
      ...(playerSource === "afterlight" ? { afterlightServer } : {}),
    };
    return getSourceUrl(
      playerSource,
      "movie",
      srcId.id,
      null,
      null,
      extraParams,
      playerAccentColor,
      playerSubLang,
    );
  }, [
    isAnime,
    item.isFreudx,
    item.isKpm,
    freudxServers,
    freudxServerIdx,
    kpmServers,
    kpmServerIdx,
    playerSource,
    afterlightServer,
    anilistData,
    dubMode,
    srcId.id,
    playerAccentColor,
    playerSubLang,
    resumeSessionTarget.savedSecs,
  ]);
  const [downloaderFolder, setDownloaderFolder] = useState(
    () => storage.get("downloaderFolder") || "",
  );

  // Blocked request stats
  const {
    sessionTotal: blockedSession,
    alltimeTotal: blockedAlltime,
    showModal: showBlockedModal,
    setShowModal: setShowBlockedModal,
    getSessionDomains: getBlockedDomains,
  } = useBlockedStats(item.id);

  // Age rating
  const [rating, setRating] = useState(() => getRatingForItem(item, {}));
  const ageLimitSetting = useMemo(() => getAgeLimitSetting(storage), []);
  const ratingCountry = useMemo(() => getRatingCountry(storage), []);
  const restricted = isRestricted(rating.minAge, ageLimitSetting);

  const progressKey = `movie_${item.id}`;
  const pct = progress[progressKey] || 0;
  const isWatched = !!watched?.[progressKey];
  const hasProgress = pct > 0;

  // ── Derived display values (must be declared before any callbacks that use them) ──
  const d = details || item;
  const title = d.title || d.name;
  const year = (d.release_date || "").slice(0, 4);
  const mediaName = `${title}${year ? " (" + year + ")" : ""}`;

  const { watchedSecs, totalSecs, displayPct, progressLabel } = useMemo(() => {
    const watchedSecs = storage.get("dlTime_" + progressKey) || 0;
    const totalSecs = d?.runtime ? d.runtime * 60 : 0;
    const derivedPct =
      watchedSecs > 0 && totalSecs > 0
        ? Math.floor((watchedSecs / totalSecs) * 100)
        : 0;
    const displayPct = pct > 0 ? pct : derivedPct;
    const fmt = (s) => {
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = Math.floor(s % 60);
      return h > 0
        ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
        : `${m}:${String(sec).padStart(2, "0")}`;
    };
    const progressLabel =
      watchedSecs > 0 && totalSecs > 0
        ? `${fmt(watchedSecs)} / ${fmt(totalSecs)}`
        : watchedSecs > 0
          ? fmt(watchedSecs)
          : displayPct > 0
            ? `${displayPct}%`
            : null;
    return { watchedSecs, totalSecs, displayPct, progressLabel };
  }, [progressKey, pct, d?.runtime]);

  // Read threshold from settings (default 20s), stable across renders
  const [watchedThreshold] = useState(
    () => storage.get("watchedThreshold") ?? 20,
  );

  // Ref to prevent double-marking
  const autoMarkedRef = useRef(false);
  // Tracks last known playback position, used to detect resolution-change resets
  const lastKnownTimeRef = useRef(0);
  const durationRef = useRef(0);
  // Timestamp until which we ignore reset detection (post-seekback cooldown)
  const seekBackCooldownRef = useRef(0);
  // Point the player at one server; "afterlight:x" addresses a sub-server.
  const selectServer = useCallback((key) => {
    const [id, sub] = key.split(":");
    setPlayerSource(id);
    if (sub) setAfterlightServer(sub);
    setM3u8Url(null);
    setInterceptedSubs([]);
    resolvedPlayerUrlRef.current = null;
    setResolvedPlayerUrl(null);
    resolvingUrlRef.current = false;
    setResolvingUrl(false);
    setResolveError(null);
  }, []);
  const finder = useServerFinder({
    playing,
    suspended:
      sourceIsAsync(playerSource) ||
      playerSource === "kpm" ||
      !!item.isFreudx ||
      !!item.isKpm,
    sessionKey: progressKey,
    titleKey: `movie_${item.id}`,
    isMovie: true,
    isAnime,
    language: (details || item).original_language,
    wantsMultiAudio: getPreferredAudioLang() !== "english",
    selectServer,
    webviewRef,
    streamUrl: m3u8Url,
    sourceError: srcId.error,
  });

  // Catalogue entries that bring their own list of servers.
  const customServers = item.isFreudx
    ? { list: freudxServers, index: freudxServerIdx, select: setFreudxServerIdx }
    : item.isKpm
      ? { list: kpmServers, index: kpmServerIdx, select: setKpmServerIdx }
      : null;

  const pendingResumeRef = usePlayerResume({
    webviewRef,
    playing,
    sourceKey: `${playerSource}_${finder.attempt}_${item.id}`,
    resumeTarget: resumeSessionTarget,
    progressViaFrames,
    lastKnownTimeRef,
  });

  useEffect(() => {
    if (!isAndroidTv() || playing || showCast || showTrailer || showBlockedModal || showDownload) return;
    const t = setTimeout(() => {
      const cur = getGamepadFocus();
      if (!cur || cur.closest(".tv-topbar")) {
        clearGamepadFocus();
        ensureInitialFocus();
      }
    }, 80);
    return () => clearTimeout(t);
  }, [details, trailerKey, playing, showCast, showTrailer, showBlockedModal, showDownload]);

  useEffect(() => {
    let mounted = true;
    if (item.isFreudx) {
      setDetails(item);
      setFreudxServers([]);
      setFreudxServerIdx(0);
      fetchFreudxServers(item.freudxUrl)
        .then((servers) => {
          if (mounted) setFreudxServers(servers);
        })
        .catch(() => {});
      return () => {
        mounted = false;
      };
    }
    if (item.isKpm) {
      setDetails(item);
      setKpmServers([]);
      setKpmServerIdx(0);
      fetchKpmServers(item.kpmUrl)
        .then((servers) => {
          if (mounted) setKpmServers(servers);
        })
        .catch(() => {});
      return () => {
        mounted = false;
      };
    }
    tmdbFetch(`/movie/${item.id}`, apiKey)
      .then((d) => {
        if (mounted) setDetails(d);
      })
      .catch(() => {
        if (mounted) setDetails(item);
      });
    return () => {
      mounted = false;
    };
  }, [item.id, item.isFreudx, item.freudxUrl, apiKey]);

  useEffect(() => {
    if (item.isFreudx || item.isKpm) return;
    let mounted = true;
    fetchMovieRating(item.id, apiKey, ratingCountry).then((r) => {
      if (mounted) setRating(r);
    });
    return () => {
      mounted = false;
    };
  }, [item.id, item.isFreudx, item.isKpm, apiKey, ratingCountry]);

  useEffect(() => {
    if (item.isFreudx || item.isKpm) return;
    let mounted = true;
    tmdbFetch(`/movie/${item.id}/videos`, apiKey)
      .then((data) => {
        if (!mounted) return;
        const videos = data.results || [];
        const trailer =
          videos.find((v) => v.type === "Trailer" && v.site === "YouTube") ||
          videos.find((v) => v.site === "YouTube");
        if (trailer) setTrailerKey(trailer.key);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [item.id, apiKey]);

  // Fetch movie collection (sequels/prequels)
  useEffect(() => {
    setCollection(null);
    if (!details?.belongs_to_collection?.id) return;
    let mounted = true;
    tmdbFetch(`/collection/${details.belongs_to_collection.id}`, apiKey)
      .then((data) => {
        if (!mounted) return;
        const parts = (data.parts || [])
          .map((p) => ({ ...p, media_type: "movie" }))
          .sort((a, b) =>
            (a.release_date || "").localeCompare(b.release_date || ""),
          );
        if (parts.length > 1) {
          setCollection({ name: data.name, parts });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [details?.belongs_to_collection?.id, apiKey]);

  // Reset m3u8 URL, subtitle URL and source menu whenever the movie or source changes
  useEffect(() => {
    setM3u8Url(null);
    setInterceptedSubs([]);
    setShowSourceMenu(false);
    setAnilistData(null);
    resolvedPlayerUrlRef.current = null;
    setResolvedPlayerUrl(null);
    resolvingUrlRef.current = false;
    setResolvingUrl(false);
    setResolveError(null);
    setWebviewLoading(true); // instantly blank the player on every source/item switch
  }, [item.id, playerSource, dubMode]);

  // Fetch AniList data + auto-set source for anime/non-anime
  useEffect(() => {
    let mounted = true;
    if (isAnime) {
      fetchAnilistData(item.title || item.name, "ANIME", item.id).then(
        (data) => {
          if (mounted && data) setAnilistData(data);
        },
      );
      // Switch to anime source if current source is not an anime source
      // (anime-only tagged sources and anime-capable ones like Vidnest are fine)
      if (!sourceIsAnimeCapable(playerSource)) {
        const saved = storage.get("playerSource");
        setPlayerSource(
          sourceIsAnimeCapable(saved) ? saved : ANIME_DEFAULT_SOURCE,
        );
      }
    } else {
      // Switch back to non-anime source if current source is anime-only
      const currentSrc = PLAYER_SOURCES.find((s) => s.id === playerSource);
      if (currentSrc?.tag) {
        const saved = storage.get("playerSource");
        const savedSrc = PLAYER_SOURCES.find((s) => s.id === saved);
        setPlayerSource(!savedSrc?.tag ? saved : NON_ANIME_DEFAULT_SOURCE);
      }
    }
    return () => {
      mounted = false;
    };
  }, [item.id, isAnime]);

  // Resolve HiAnime movie URL via main-process IPC (scraping, no CORS)
  useEffect(() => {
    if (!playing) return;
    const epKey = `movie_${item.id}_${dubMode}`;

    // Auto-failover: if a previous attempt taught us HiAnime doesn't have
    // this title, skip straight to the cached fallback source.
    if (sourceIsAsync(playerSource)) {
      const cached = getFailoverSource(epKey);
      if (cached && cached !== playerSource) {
        setM3u8Url(null);
        setInterceptedSubs([]);
        resolvedPlayerUrlRef.current = null;
        setResolvedPlayerUrl(null);
        resolvingUrlRef.current = false;
        setResolvingUrl(false);
        setResolveError(null);
        setPlayerSource(cached);
        return;
      }
    }

    if (!sourceIsAsync(playerSource)) return;
    if (!window.electron?.resolveHiAnime) {
      const next = getNextNonAsyncSource(playerSource) || NON_ANIME_DEFAULT_SOURCE;
      setPlayerSource(next);
      return;
    }
    // Use refs as guards
    if (resolvedPlayerUrlRef.current || resolvingUrlRef.current) return;
    resolvingUrlRef.current = true;
    setResolvingUrl(true);
    setResolveError(null);
    const startTime = storage.get("dlTime_" + progressKey) || 0;
    let mounted = true;
    window.electron
      .resolveHiAnime({
        title,
        seasonNumber: 1,
        episodeNumber: 1,
        isMovie: true,
        translationType: dubMode,
      })
      .then((res) => {
        if (!mounted) return;
        if (res?.ok && res.url) {
          clearFailoverSource(epKey);
          if (res.isDirectMp4 !== undefined) {
            window.electron
              .setPlayerVideo({
                url: res.url,
                referer: res.referer || "https://hianime.at/",
                subtitle: res.subtitle || null,
                startTime,
              })
              .then((r) => {
                if (!mounted) return;
                resolvedPlayerUrlRef.current = r.playerUrl;
                setResolvedPlayerUrl(r.playerUrl);
                setM3u8Url(res.url);
              })
              .catch(() => {
                if (mounted) setResolveError("Failed to start local player");
              });
          } else {
            resolvedPlayerUrlRef.current = res.url;
            setResolvedPlayerUrl(res.url);
          }
        } else {
          // HiAnime doesn't have this title → switch to the next source
          // automatically and remember the choice for next time.
          const next = getNextNonAsyncSource(playerSource);
          if (next) {
            setFailoverSource(epKey, next);
            setM3u8Url(null);
            setInterceptedSubs([]);
            resolvedPlayerUrlRef.current = null;
            setResolvedPlayerUrl(null);
            setResolveError(null);
            setPlayerSource(next);
          } else {
            setResolveError(res?.error || "Movie not found on HiAnime");
          }
        }
      })
      .catch((e) => {
        if (mounted) setResolveError(e.message || "Error");
      })
      .finally(() => {
        if (mounted) {
          resolvingUrlRef.current = false;
          setResolvingUrl(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [playing, playerSource, dubMode]);

  useEffect(() => {
    if (!window.electron) return;
    const handler = window.electron.onM3u8Found((url) => {
      setM3u8Url((prev) => (prev !== url ? url : prev));
    });
    return () => window.electron.offM3u8Found(handler);
  }, []);

  // Close source dropdown on scroll or click-outside
  useEffect(() => {
    if (!showSourceMenu) return;
    const openedAt = Date.now();
    const close = (e) => {
      // Keep the list open while it is scrolled itself, and through the tail of
      // a page scroll that was still settling when it was opened.
      if (e?.target?.closest?.(".source-dropdown")) return;
      if (e?.type === "scroll" && Date.now() - openedAt < 500) return;
      setShowSourceMenu(false);
    };
    window.addEventListener("scroll", close, { capture: true, passive: true });
    const handleClick = (e) => {
      if (
        sourceRef.current?.contains(e.target) ||
        e.target.closest(".source-dropdown")
      )
        return;
      close();
    };
    document.addEventListener("mousedown", handleClick);
    return () => {
      window.removeEventListener("scroll", close, { capture: true });
      document.removeEventListener("mousedown", handleClick);
    };
  }, [showSourceMenu]);

  useEffect(() => {
    if (!window.electron) return;
    const handler = window.electron.onSubtitleFound(({ url, lang }) => {
      // Only keep VTT, deduplicate per language (latest wins)
      if (!url || !url.toLowerCase().includes(".vtt")) return;
      setInterceptedSubs((prev) => {
        const filtered = prev.filter((s) => s.lang !== lang);
        return [...filtered, { url, lang: lang || "unknown" }];
      });
    });
    return () => window.electron.offSubtitleFound(handler);
  }, []);

  // Reset auto-mark guard when a new movie loads or watched state resets
  useEffect(() => {
    autoMarkedRef.current = false;
    lastKnownTimeRef.current = 0;
    seekBackCooldownRef.current = 0;
  }, [item.id, isWatched]);

  // Show loader instantly when play starts
  useEffect(() => {
    if (playing) setWebviewLoading(true);
  }, [playing]);

  // ── Webview memory cleanup ────────────────────────────────────────────────
  // useLayoutEffect fires synchronously BEFORE React mutates the DOM, so the
  // webview is still attached when we navigate it to about:blank.
  // This lets Chromium unload.
  useLayoutEffect(() => {
    if (playing) return;
    const wv = webviewRef.current;
    if (wv) {
      try {
        wv.src = "about:blank";
      } catch {}
    }
  }, [playing]);

  // On unmount: signal main process to destroy the player WebContents and flush session cache.
  useEffect(() => {
    return () => {
      window.electron?.playerStopped?.();
    };
  }, []);

  // ── Controller support: play/pause, seek, volume, fullscreen ─────────────
  // Only active while the "controller support" setting is on.
  const [gamepadEnabled, setGamepadEnabled] = useState(
    () => storage.get(STORAGE_KEYS.GAMEPAD_ENABLED) !== false, // default on
  );
  useEffect(() => {
    const handler = () =>
      setGamepadEnabled(storage.get(STORAGE_KEYS.GAMEPAD_ENABLED) !== false);
    window.addEventListener("streambert:gamepad-settings-changed", handler);
    return () =>
      window.removeEventListener(
        "streambert:gamepad-settings-changed",
        handler,
      );
  }, []);

  useEffect(() => {
    setPlayerGamepadActive(gamepadEnabled && playing);
    return () => setPlayerGamepadActive(false);
  }, [playing, gamepadEnabled]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || !playing || !gamepadEnabled) return;

    const inject = () => {
      wv.executeJavaScript(GAMEPAD_PLAYER_SCRIPT).catch(() => {});
    };
    wv.addEventListener("dom-ready", inject);
    try {
      inject();
    } catch {}

    // Poll for a B-button "leave the player" request from the guest script.
    const exitPoll = setInterval(async () => {
      try {
        const requested = await wv.executeJavaScript(GAMEPAD_EXIT_CHECK_JS);
        if (requested) {
          wv.executeJavaScript(GAMEPAD_EXIT_RESET_JS).catch(() => {});
          setPlaying(false);
        }
      } catch {}
    }, 250);

    return () => {
      wv.removeEventListener("dom-ready", inject);
      clearInterval(exitPoll);
      try {
        wv.executeJavaScript(GAMEPAD_CLEANUP_JS);
      } catch {}
    };
    // playerSource: the webview is remounted when the UA mode changes
  }, [playing, gamepadEnabled, playerSource]);

  // Resolve KPM consolidated server when user selects "KPM" on any movie
  useEffect(() => {
    if (item.isKpm || item.isFreudx || playerSource !== "kpm" || !playing) return;
    let mounted = true;
    setKpmServers([]);
    setKpmServerIdx(0);
    const fallbackFromKpm = (msg) => {
      if (!mounted) return;
      // Leaving KPM lets the automatic server finder take over.
      onToast?.(`${msg}. Finding another server.`);
      setPlayerSource(NON_ANIME_DEFAULT_SOURCE);
    };
    searchKpmByTitle(title)
      .then(async (matches) => {
        if (!mounted) return;
        if (!matches.length) {
          fallbackFromKpm(`Not found on KPM`);
          return;
        }
        const servers = await fetchKpmServers(matches[0].kpmUrl);
        if (!mounted) return;
        if (!servers.length) {
          fallbackFromKpm(`No KPM stream available`);
          return;
        }
        setKpmServers(servers);
      })
      .catch(() => fallbackFromKpm(`KPM unavailable`));
    return () => {
      mounted = false;
    };
  }, [item.isKpm, item.isFreudx, playerSource, playing, title]);

  // Attach webview load events so we know when the new source has painted,
  // and automatically fail over to the next server if an embed fails or stalls.
  useEffect(() => {
    if (!playing) return;
    window.electron?.setCurrentProvider?.(
      playerSource === "afterlight"
        ? `afterlight:${afterlightServer}`
        : playerSource,
    );
    const switchH = window.electron?.onSwitchProvider?.((nextId) => {
      if (!nextId) return;
      if (nextId === "__next__") {
        finder.next();
        return;
      }
      clearFailoverSource(`movie_${item.id}_${dubMode}`);
      if (nextId === "kpm") {
        selectServer("kpm");
        return;
      }
      finder.pick(nextId === "afterlight" ? `afterlight:${afterlightServer}` : nextId);
    });
    const wv = webviewRef.current;
    if (!wv) return () => { if (switchH) window.electron?.offSwitchProvider?.(switchH); };
    let settled = false;
    const advanceSource = () => {
      if (settled || sourceIsAsync(playerSource)) {
        setWebviewLoading(false);
        return;
      }
      settled = true;
      if (item.isFreudx) {
        if (freudxServerIdx + 1 < freudxServers.length) {
          const nextIdx = freudxServerIdx + 1;
          setWebviewLoading(true);
          setFreudxServerIdx(nextIdx);
        } else {
          setWebviewLoading(false);
        }
        return;
      }
      if (item.isKpm) {
        if (kpmServerIdx + 1 < kpmServers.length) {
          const nextIdx = kpmServerIdx + 1;
          onToast?.(`Switching to ${kpmServers[nextIdx].label}…`);
          setWebviewLoading(true);
          setKpmServerIdx(nextIdx);
        } else {
          setWebviewLoading(false);
        }
        return;
      }
      setWebviewLoading(false); // useServerFinder moves on from here
    };
    const onFinish = () => {
      settled = true;
      clearTimeout(failTimer);
      setWebviewLoading(false);
    };
    const onFail = (e) => {
      if (e && e.errorCode === -3) return; // ERR_ABORTED on source switch
      clearTimeout(failTimer);
      advanceSource();
    };
    const failTimer = setTimeout(advanceSource, 15000);
    wv.addEventListener("did-finish-load", onFinish);
    wv.addEventListener("did-fail-load", onFail);
    return () => {
      if (switchH) window.electron?.offSwitchProvider?.(switchH);
      clearTimeout(failTimer);
      wv.removeEventListener("did-finish-load", onFinish);
      wv.removeEventListener("did-fail-load", onFail);
    };
  }, [playing, finder.next, finder.pick, playerSource, afterlightServer, item.id, item.isFreudx, freudxServers, freudxServerIdx]);

  // ── Auto-track progress + auto-watched every 5s ──────────────────────────
  useEffect(() => {
    if (!playing || !sourceSupportsProgress(playerSource)) return;
    let interval = null;
    const timer = setTimeout(() => {
      interval = setInterval(async () => {
        try {
          const wv = webviewRef.current;
          if (!wv) return;
          let result;
          // When the pop-out window is open the main webview shows about:blank
          // -> query the pip window's webContents directly.
          if (
            pipWebContentsIdRef.current != null &&
            window.electron?.queryVideoProgress
          ) {
            result = await window.electron.queryVideoProgress(
              pipWebContentsIdRef.current,
            );
          } else if (progressViaFrames && window.electron?.queryVideoProgress) {
            result = await window.electron.queryVideoProgress(
              wv.getWebContentsId(),
            );
          } else {
            result = await wv.executeJavaScript(buildProgressQueryScript());
          }
          if (pendingResumeRef.current) return;
          if (result && result.duration > 0) {
            durationRef.current = result.duration;
            const ct = result.currentTime;

            // ── Resolution-change reset detection ──────────────────────────
            // Videasy resets to 0 on quality change. We only seek back if:
            // - ct is near zero (≤5s)
            // - we were well into the video (>30s)
            // - the user did NOT manually seek in the last 6s
            const now = Date.now();
            if (
              !sourceSkipsResetGuard(playerSource) &&
              lastKnownTimeRef.current > 30 &&
              ct <= 5 &&
              !result.recentUserSeek
            ) {
              if (now > seekBackCooldownRef.current) {
                // First reset: seek back and start cooldown
                const seekTo = lastKnownTimeRef.current;
                seekBackCooldownRef.current = now + 8000;
                try {
                  await wv.executeJavaScript(`
                    (() => {
                      const v = document.querySelector('video')
                      if (v) v.currentTime = ${seekTo}
                    })()
                  `);
                } catch {}
              }
              // In both cases (first reset or cooldown): skip progress save with wrong position
              return;
            }

            // If user seeked, update ref to their chosen position immediately
            if (result.recentUserSeek && result.lastUserSeekTo !== null) {
              lastKnownTimeRef.current = result.lastUserSeekTo;
            } else {
              lastKnownTimeRef.current = ct;
            }
            const p = Math.floor((ct / result.duration) * 100);
            saveProgressRef.current(progressKey, Math.min(p, 100));
            // Also persist actual seconds so DownloadsPage can show resume position
            storage.set("dlTime_" + progressKey, Math.floor(ct));

            // Auto-mark watched when remaining time ≤ threshold
            const remaining = result.duration - ct;
            if (
              !autoMarkedRef.current &&
              remaining <= watchedThreshold &&
              remaining >= 0
            ) {
              autoMarkedRef.current = true;
              onMarkWatchedRef.current?.(progressKey);
            }
          }
        } catch {}
      }, 5000);
    }, 3000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, [playing, progressKey, watchedThreshold, playerSource, progressViaFrames]);

  const flushMovieProgress = useCallback(() => {
    if (pendingResumeRef.current) return;
    const ct = lastKnownTimeRef.current;
    const dur = durationRef.current;
    if (ct > 5) {
      storage.set("dlTime_" + progressKey, Math.floor(ct));
      if (dur > 0) {
        const p = Math.min(Math.floor((ct / dur) * 100), 100);
        saveProgressRef.current(progressKey, p);
      }
    }
  }, [progressKey, pendingResumeRef]);

  const stopPlayback = useCallback(() => {
    flushMovieProgress();
    setPlayerFullscreen(false);
    document.documentElement.removeAttribute("data-player-fullscreen");
    setPlaying(false);
    try {
      window.electron?.setFullscreen?.(false);
      if (document.fullscreenElement) document.exitFullscreen?.();
      window.electron?.playerStopped?.();
    } catch {}
    if (isAndroidTv()) {
      clearGamepadFocus();
      setTimeout(() => ensureInitialFocus(), 100);
    }
  }, [flushMovieProgress]);

  const handlePlay = useCallback(
    (fromRestart = false) => {
      if (fromRestart === true && playing) {
        setResumeSessionTarget({ savedSecs: 0, savedPct: 0 });
        lastKnownTimeRef.current = 0;
        storage.set("dlTime_" + progressKey, 0);
        try {
          webviewRef.current
            ?.executeJavaScript(
              `(() => { const v = document.querySelector('video'); if (v) { v._internalSeekAt = Date.now(); v.currentTime = 0; var p = v.play && v.play(); if (p && p.catch) p.catch(function(){}); } })()`,
            )
            ?.catch(() => {});
        } catch {}
        return;
      }
      const target = readSavedResumeState(progressKey, progress, isWatched);
      if (target.savedSecs <= 5 && watchedSecs > 5 && !isWatched) {
        target.savedSecs = Math.floor(watchedSecs);
      }
      setResumeSessionTarget(target);
      lastKnownTimeRef.current = target.savedSecs || 0;
      setM3u8Url(null);
      setInterceptedSubs([]);
      setPlaying(true);
      if (
        isAndroidTv() &&
        loadTvPrefs().autoFullscreen !== false
      ) {
        setPlayerFullscreen(true);
        document.documentElement.setAttribute("data-player-fullscreen", "1");
        window.electron?.setFullscreen?.(true);
      }
      onHistory({ ...d, media_type: "movie" });
    },
    [d, onHistory, playing, progressKey, progress, isWatched, watchedSecs],
  );

  const autoPlayFiredRef = useRef(false);
  useEffect(() => {
    autoPlayFiredRef.current = false;
  }, [item.id]);
  useEffect(() => {
    if (
      item.autoPlay &&
      !autoPlayFiredRef.current &&
      !restricted &&
      details
    ) {
      autoPlayFiredRef.current = true;
      handlePlay(false);
    }
  }, [item.autoPlay, restricted, details, handlePlay]);

  // Android Back exits fullscreen (Mobile) or stops playback (TV)
  useEffect(() => {
    if (!playing) return;
    const tvExit = () => {
      if (isAndroidMobile()) {
        setPlayerFullscreen(false);
        document.documentElement.removeAttribute("data-player-fullscreen");
        window.electron?.setFullscreen?.(false);
        return;
      }
      stopPlayback();
    };
    window.addEventListener("streambert:tv-exit-fullscreen", tvExit);
    return () => {
      window.removeEventListener("streambert:tv-exit-fullscreen", tvExit);
      document.documentElement.removeAttribute("data-player-fullscreen");
      window.electron?.setFullscreen?.(false);
    };
  }, [playing, stopPlayback]);

  // Intercept fullscreen requests from embedded players (vidsrc / 2embed use
  // the native Fullscreen API which would otherwise fullscreen the entire app).
  // Videasy and HiAnime handle fullscreen internally via CSS, skip those.
  useEffect(() => {
    if (!playing) return;
    if (!NEEDS_INTERCEPT.includes(playerSource)) return;
    const enterH = window.electron?.onWebviewEnterFullscreen?.(() => {
      setPlayerFullscreen(true);
      document.documentElement.setAttribute("data-player-fullscreen", "1");
    });
    const leaveH = window.electron?.onWebviewLeaveFullscreen?.(() => {
      setPlayerFullscreen(false);
      document.documentElement.removeAttribute("data-player-fullscreen");
      if (document.fullscreenElement) document.exitFullscreen?.();
    });
    return () => {
      if (enterH) window.electron?.offWebviewEnterFullscreen?.(enterH);
      if (leaveH) window.electron?.offWebviewLeaveFullscreen?.(leaveH);
      document.documentElement.removeAttribute("data-player-fullscreen");
    };
  }, [playing, playerSource]);

  // ── PiP pop-out: navigate main webview away so only one stream is active ──
  useEffect(() => {
    if (!playing) return;
    const openH = window.electron?.onPipOpened?.(async () => {
      setPipOpen(true);
      pipWebContentsIdRef.current =
        (await window.electron.getPipWebContentsId?.()) ?? null;
    });
    const closeH = window.electron?.onPipClosed?.(() => {
      pipUrlRef.current = null;
      pipWebContentsIdRef.current = null;
      setPipOpen(false);
    });
    return () => {
      if (openH) window.electron?.offPipOpened?.(openH);
      if (closeH) window.electron?.offPipClosed?.(closeH);
    };
  }, [playing]);

  const handleSetDownloaderFolder = useCallback((folder) => {
    setDownloaderFolder(folder);
    storage.set("downloaderFolder", folder);
  }, []);

  // Prefer AniList metadata for anime when available
  const displayOverview =
    isAnime && anilistData?.description
      ? cleanAnilistDescription(anilistData.description)
      : d.overview;
  const displayScore =
    isAnime && anilistData?.averageScore
      ? (anilistData.averageScore / 10).toFixed(1)
      : d.vote_average > 0
        ? d.vote_average.toFixed(1)
        : null;
  const displayGenres =
    isAnime && anilistData?.genres?.length
      ? anilistData.genres.map((g, i) => ({ id: i, name: g }))
      : d.genres || [];

  // Unreleased detection
  const isUnreleased = useMemo(() => {
    if (!d.release_date) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return new Date(d.release_date) > today;
  }, [d.release_date]);

  // Check if this movie is already downloaded or currently downloading
  const movieDownload = (downloads || []).find(
    (dl) =>
      dl.mediaType === "movie" &&
      (dl.tmdbId === item.id || dl.mediaId === item.id) &&
      (dl.status === "completed" ||
        dl.status === "local" ||
        dl.status === "downloading"),
  );

  return (
    <div className="fade-in">
      <div className="detail-hero">
        <div
          className="detail-bg"
          style={{
            backgroundImage: `url(${imgUrl(d.backdrop_path, "w1280")})`,
          }}
        />
        <div className="detail-gradient" />
        <div className="detail-content">
          <div className="detail-poster" style={{ position: "relative" }}>
            {d.poster_path ? (
              <img src={imgUrl(d.poster_path)} alt={title} loading="lazy" />
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text3)",
                }}
              >
                <FilmIcon />
              </div>
            )}
            {isWatched && (
              <div className="detail-watched-badge">
                <WatchedIcon size={36} />
              </div>
            )}
          </div>
          <div className="detail-info">
            <div className="detail-type">Movie</div>
            <div className="detail-title">{title}</div>
            <div className="genres">
              {displayGenres.map((g) => (
                <span key={g.id} className="genre-tag">
                  {g.name}
                </span>
              ))}
            </div>
            <div className="detail-meta">
              {displayScore && (
                <span className="detail-rating">
                  <StarIcon /> {displayScore}
                </span>
              )}
              {year && <span>{year}</span>}
              {d.runtime && <span>{d.runtime} min</span>}
              {d.original_language && (
                <span>{d.original_language?.toUpperCase()}</span>
              )}
            </div>
            {rating.cert && (
              <div
                className={`age-rating-pill${restricted ? " age-rating-pill--restricted" : ""}`}
              >
                {restricted ? (
                  <RatingLockIcon size={13} />
                ) : (
                  <RatingShieldIcon size={13} />
                )}
                <span className="age-rating-pill-cert">{rating.cert}</span>
                {restricted && (
                  <span className="age-rating-pill-label">
                    Inappropriate for your age setting
                  </span>
                )}
              </div>
            )}
            <p className="detail-overview">{displayOverview}</p>
            {!isWatched && displayPct > 0 && (
              <div className="progress-bar-row" style={{ marginBottom: 12 }}>
                <div className="progress-bar-outer">
                  <div
                    className="progress-bar-fill"
                    style={{ width: `${Math.min(displayPct, 100)}%` }}
                  />
                </div>
                <span style={{ fontSize: 12, color: "var(--text3)" }}>
                  {progressLabel}
                </span>
              </div>
            )}
            <div className="detail-actions">
              {isUnreleased ? (
                <button
                  className="btn btn-primary btn-restricted"
                  disabled
                  title="This movie has not been released yet"
                >
                  <LockIcon size={15} /> Unreleased
                </button>
              ) : restricted ? (
                <button
                  className="btn btn-primary btn-restricted"
                  disabled
                  title="Inappropriate for your age rating setting"
                >
                  <LockIcon size={15} /> Restricted
                </button>
              ) : (
                <button
                  className="btn btn-primary"
                  onClick={() => handlePlay(playing)}
                >
                  <PlayIcon />{" "}
                  {playing
                    ? "Restart"
                    : (hasProgress || watchedSecs > 0) && !isWatched
                      ? progressLabel
                        ? `Resume (${progressLabel})`
                        : "Resume"
                      : "Play"}
                </button>
              )}
              {trailerKey &&
                (restricted ? (
                  <button
                    className="btn btn-secondary btn-restricted"
                    disabled
                    title="Inappropriate for your age rating setting"
                  >
                    <LockIcon size={15} /> Trailer
                  </button>
                ) : (
                  <button
                    className="btn btn-secondary"
                    onClick={() => setShowTrailer(true)}
                  >
                    <TrailerIcon /> Trailer
                  </button>
                ))}
              <button
                className="btn btn-secondary"
                onClick={() => setShowCast(true)}
              >
                <CastIcon /> Cast
              </button>
              <AudioPrefButton />
              <button className="btn btn-secondary" onClick={onSave}>
                {isSaved ? <BookmarkFillIcon /> : <BookmarkIcon />}
                {isSaved ? "Saved" : "Save"}
              </button>
              {onToggleFavorite && (
                <button className="btn btn-secondary" onClick={onToggleFavorite}>
                  {isFavorite ? <HeartFillIcon /> : <HeartIcon />}
                  {isFavorite ? "Favorited" : "Favorite"}
                </button>
              )}
              {!isUnreleased &&
                (isWatched ? (
                  <button
                    className="btn btn-ghost watched-btn"
                    onClick={() => onMarkUnwatched?.(progressKey)}
                  >
                    <WatchedIcon size={16} /> Watched
                  </button>
                ) : (
                  <>
                    <button
                      className="btn btn-ghost"
                      onClick={() => onMarkWatched?.(progressKey)}
                    >
                      <CheckIcon size={15} /> Mark Watched
                    </button>
                    {hasProgress && (
                      <button
                        className="btn btn-ghost"
                        style={{ fontSize: 13 }}
                        onClick={() => {
                          saveProgress(progressKey, 0);
                          storage.set("dlTime_" + progressKey, null);
                        }}
                      >
                        ⊘ Not Started
                      </button>
                    )}
                  </>
                ))}
              <button className="btn btn-ghost" onClick={onBack}>
                <BackIcon /> Back
              </button>
            </div>
          </div>
        </div>
      </div>

      {playing && !restricted && !isUnreleased && (
        <div className="section">
          <div
            className={`player-wrap${playerFullscreen ? " player-wrap--fullscreen" : ""}`}
            ref={playerWrapRef}
          >
            {/* Universal source-loading overlay, shown instantly on every source/item switch */}
            {finder.checking && !pipOpen && (
              <ServerFinderOverlay
                finder={finder}
                art={imgUrl(d.backdrop_path, "w300")}
                onStop={stopPlayback}
              />
            )}
            {webviewLoading && !finder.checking && !resolveError && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  zIndex: 10,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.92)",
                  gap: 14,
                  borderRadius: "inherit",
                }}
              >
                {sourceIsAsync(playerSource) ? (
                  <HiAnimeLoader
                    what="movie"
                    playerStarting={!resolvingUrl && !!resolvedPlayerUrl}
                  />
                ) : (
                  <>
                    <div className="spinner" />
                    <span style={{ fontSize: 14, color: "var(--text2)" }}>
                      {`Loading ${PLAYER_SOURCES.find((s) => s.id === playerSource)?.label ?? "source"}…`}
                    </span>
                  </>
                )}
              </div>
            )}
            {/* HiAnime: error if lookup failed */}
            {sourceIsAsync(playerSource) && resolveError && !resolvingUrl && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  zIndex: 10,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.85)",
                  gap: 10,
                  borderRadius: "inherit",
                }}
              >
                <WarningIcon size={28} />
                <span style={{ fontSize: 14, color: "var(--text2)" }}>
                  Movie not found on HiAnime
                </span>
                <span style={{ fontSize: 12, color: "var(--text3)" }}>
                  {resolveError}
                </span>
                <span style={{ fontSize: 12, color: "var(--text3)" }}>
                  Try a different source, or switch sub/dub.
                </span>
              </div>
            )}
            {/* ID conversion failed (sources that need an IMDb / Kinopoisk ID) */}
            {srcId.error && !finder.active && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  zIndex: 11,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.85)",
                  gap: 10,
                  borderRadius: "inherit",
                }}
              >
                <WarningIcon size={28} />
                <span style={{ fontSize: 14, color: "var(--text2)" }}>
                  Could not resolve the {srcId.idLabel} for this title
                </span>
                <span style={{ fontSize: 12, color: "var(--text3)" }}>
                  {srcId.error}. Try a different source.
                </span>
              </div>
            )}
            {/* Pop-out active: main stream is paused, pop-out has the real player */}
            {pipOpen && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  zIndex: 20,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.92)",
                  gap: 16,
                  borderRadius: "inherit",
                }}
              >
                <PopOutIcon size={36} />
                <span
                  style={{
                    fontSize: 15,
                    color: "var(--text1)",
                    fontWeight: 600,
                  }}
                >
                  Playing in pop-out window
                </span>
                <span
                  style={{
                    fontSize: 12,
                    color: "var(--text2)",
                    textAlign: "center",
                    maxWidth: 260,
                  }}
                >
                  Closing the pop-out will reload the player here.
                </span>
                <button
                  className="player-overlay-btn"
                  onClick={() => window.electron?.closePipWindow?.()}
                  style={{ marginTop: 4 }}
                >
                  Close pop-out &amp; return
                </button>
              </div>
            )}
            <EmbedWebview
              ref={webviewRef}
              // A fresh guest per UA mode: loadURL's userAgent override sticks
              // to the WebContents, so it can't be unset on a reused webview.
              key={sourceUsesCleanUa(playerSource) ? "ua-clean" : "ua-default"}
              useragent={
                sourceUsesCleanUa(playerSource) ? CLEAN_USER_AGENT : undefined
              }
              src={
                pipOpen || finder.phase === "analysing"
                  ? "about:blank"
                  : sourceIsAsync(playerSource)
                    ? resolvedPlayerUrl || "about:blank"
                    : playerDirectUrl || "about:blank"
              }
              partition="persist:player"
              allowpopups="false"
              sandbox="allow-scripts allow-same-origin allow-forms"
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                width: "100%",
                height: "100%",
                border: "none",
                visibility:
                  (webviewLoading && !finder.checking) ||
                  (sourceIsAsync(playerSource) && !resolvedPlayerUrl)
                    ? "hidden"
                    : "visible",
                // Android draws the player above the page. While a server is
                // being checked it must stay visible to start playing, so it
                // shrinks to a corner instead of covering the screen.
                ...(finder.checking && isAndroidApp()
                  ? { width: 16, height: 16, maxHeight: 16, right: "auto", bottom: "auto" }
                  : null),
              }}
            />
            {/* Left-side overlay button group, flex row, no fixed px offsets */}
            <div className="player-overlay-group">
              {finder.phase === "ready" && (
                <button
                  className="player-overlay-btn player-overlay-btn--next"
                  onClick={finder.next}
                  title="Try the next server"
                >
                  Next server <ChevronRightIcon size={14} />
                </button>
              )}
              <button
                ref={sourceRef}
                className="player-overlay-btn"
                onClick={() => {
                  const rect = sourceRef.current?.getBoundingClientRect();
                  if (rect)
                    setMenuPos({ top: rect.bottom + 6, left: rect.left });
                  setShowAfterlightMenu(false);
                  setShowSourceMenu((v) => !v);
                }}
                title="Change source"
              >
                <SourceIcon />
                {item.isFreudx
                  ? (freudxServers[freudxServerIdx]?.label ?? "Freudx")
                  : item.isKpm
                    ? (kpmServers[kpmServerIdx]?.label ?? "KPM")
                    : (PLAYER_SOURCES.find((s) => s.id === playerSource)?.label ??
                      "Source")}
              </button>
              {!item.isFreudx && !item.isKpm && playerSource === "afterlight" && (
                <button
                  ref={afterlightRef}
                  className="player-overlay-btn"
                  onClick={() => {
                    const rect = afterlightRef.current?.getBoundingClientRect();
                    if (rect)
                      setAfterlightMenuPos({
                        top: rect.bottom + 6,
                        left: rect.left,
                      });
                    setShowSourceMenu(false);
                    setShowAfterlightMenu((v) => !v);
                  }}
                  title="Select Afterlight sub-server"
                >
                  {AFTERLIGHT_SERVERS.find((s) => s.id === afterlightServer)
                    ?.label ?? "Vidora"}{" "}
                  ▾
                </button>
              )}
              {/* Sub/Dub toggle: HiAnime, and anime-capable sources (Vidnest) on anime titles */}
              {(sourceIsAsync(playerSource) ||
                (isAnime && sourceSupportsAnime(playerSource))) && (
                <button
                  className="player-overlay-btn"
                  onClick={() => {
                    const next = dubMode === "sub" ? "dub" : "sub";
                    setDubMode(next);
                    storage.set(STORAGE_KEYS.HIANIME_DUB_MODE, next);
                    setM3u8Url(null);
                    setInterceptedSubs([]);
                    resolvedPlayerUrlRef.current = null;
                    setResolvedPlayerUrl(null);
                    resolvingUrlRef.current = false;
                    setResolvingUrl(false);
                    setResolveError(null);
                  }}
                  title="Toggle Sub/Dub"
                >
                  {dubMode === "sub" ? "SUB" : "DUB"}
                </button>
              )}
              {/* Blocked ads & trackers button (Electron & Android) */}
              {!isWebApp() && (
                <button
                  className="player-overlay-btn"
                  onClick={() => {
                    setShowSourceMenu(false);
                    setShowBlockedModal(true);
                  }}
                  title="Blocked ads & trackers"
                >
                  <ShieldBlockIcon />
                  {blockedSession > 0 && (
                    <span className="player-blocked-badge">{blockedSession}</span>
                  )}
                </button>
              )}
              {/* Pop-out (Electron) / Fullscreen (Android & Web) */}
              <button
                className="player-overlay-btn"
                onClick={() => {
                  if (isAndroidApp() || isWebApp()) {
                    setPlayerFullscreen((v) => {
                      const next = !v;
                      if (next) {
                        document.documentElement.setAttribute(
                          "data-player-fullscreen",
                          "1",
                        );
                        window.electron?.setFullscreen?.(true);
                        if (isWebApp()) {
                          playerWrapRef.current?.requestFullscreen?.().catch?.(() => {});
                        }
                      } else {
                        document.documentElement.removeAttribute(
                          "data-player-fullscreen",
                        );
                        window.electron?.setFullscreen?.(false);
                        if (isWebApp() && document.fullscreenElement) {
                          document.exitFullscreen?.().catch?.(() => {});
                        }
                      }
                      return next;
                    });
                    return;
                  }
                  if (pipOpen) {
                    window.electron?.closePipWindow?.();
                    return;
                  }
                  const url = sourceIsAsync(playerSource)
                    ? resolvedPlayerUrl
                    : playerDirectUrl;
                  if (!url) return;
                  pipUrlRef.current = url;
                  window.electron?.openPipWindow?.(
                    url,
                    item.title,
                    sourceUsesCleanUa(playerSource) ? CLEAN_USER_AGENT : null,
                  );
                }}
                title={
                  isAndroidApp() || isWebApp()
                    ? playerFullscreen
                      ? "Exit fullscreen"
                      : "Fullscreen"
                    : pipOpen
                      ? "Close pop-out"
                      : "Pop out player"
                }
                disabled={
                  !pipOpen &&
                  (webviewLoading ||
                    !!(sourceIsAsync(playerSource) && !resolvedPlayerUrl))
                }
                style={pipOpen ? { color: "var(--red)" } : undefined}
              >
                <PopOutIcon />
              </button>
            </div>
            {showSourceMenu && menuPos && (
              <div
                className="source-dropdown source-dropdown--fixed"
                style={{ top: menuPos.top, left: menuPos.left }}
                onClick={(e) => e.stopPropagation()}
              >
                {item.isFreudx
                  ? freudxServers.map((srv, idx) => (
                      <button
                        key={srv.id}
                        className={
                          "source-dropdown__item" +
                          (freudxServerIdx === idx
                            ? " source-dropdown__item--active"
                            : "")
                        }
                        onClick={() => {
                          setShowSourceMenu(false);
                          if (idx === freudxServerIdx) return;
                          setWebviewLoading(true);
                          setFreudxServerIdx(idx);
                        }}
                      >
                        <span>{srv.label}</span>
                        <span className="source-dropdown__note">CC</span>
                      </button>
                    ))
                  : item.isKpm
                    ? kpmServers.map((srv, idx) => (
                        <button
                          key={srv.id}
                          className={
                            "source-dropdown__item" +
                            (kpmServerIdx === idx
                              ? " source-dropdown__item--active"
                              : "")
                          }
                          onClick={() => {
                            setShowSourceMenu(false);
                            if (idx === kpmServerIdx) return;
                            setWebviewLoading(true);
                            setKpmServerIdx(idx);
                          }}
                        >
                          <span>{srv.label}</span>
                          <span className="source-dropdown__note">KPM</span>
                        </button>
                      ))
                    : PLAYER_SOURCES.filter(
                  (src) => !src.async || !!window.electron?.resolveHiAnime,
                ).map((src) => (
                  <button
                    key={src.id}
                    className={
                      "source-dropdown__item" +
                      (playerSource === src.id
                        ? " source-dropdown__item--active"
                        : "")
                    }
                    onClick={() => {
                      setShowSourceMenu(false);
                      if (src.id === playerSource) return;
                      // Manual selection wins over auto-failover
                      clearFailoverSource(`movie_${item.id}_${dubMode}`);
                      if (src.id !== "kpm")
                        storage.set(STORAGE_KEYS.PLAYER_SOURCE, src.id);
                      if (src.async || src.id === "kpm") selectServer(src.id);
                      else
                        finder.pick(
                          src.id === "afterlight"
                            ? `afterlight:${afterlightServer}`
                            : src.id,
                        );
                    }}
                  >
                    <span>{src.label}</span>
                    {src.tag && (
                      <span className="source-dropdown__tag">{src.tag}</span>
                    )}
                    {src.note && (
                      <span className="source-dropdown__note">{src.note}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
            {showAfterlightMenu && afterlightMenuPos && (
              <div
                className="source-dropdown source-dropdown--fixed"
                style={{
                  top: afterlightMenuPos.top,
                  left: afterlightMenuPos.left,
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {AFTERLIGHT_SERVERS.map((sub) => (
                  <button
                    key={sub.id}
                    className={
                      "source-dropdown__item" +
                      (afterlightServer === sub.id
                        ? " source-dropdown__item--active"
                        : "")
                    }
                    onClick={() => {
                      setShowAfterlightMenu(false);
                      if (sub.id === afterlightServer) return;
                      finder.pick(`afterlight:${sub.id}`);
                    }}
                  >
                    <span>{sub.label}</span>
                    {sub.note && (
                      <span className="source-dropdown__note">{sub.note}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
            {isElectronDesktop() && (
              <button
                className="player-overlay-btn"
                onClick={() =>
                  movieDownload
                    ? onGoToDownloads?.(movieDownload.id)
                    : (setShowSourceMenu(false), setShowDownload(true))
                }
                title={
                  movieDownload
                    ? movieDownload.status === "downloading"
                      ? "Downloading… - view in Downloads"
                      : "Already downloaded - view in Downloads"
                    : "Download"
                }
              >
                {movieDownload ? (
                  <span
                    className="player-downloaded-icon"
                    style={{
                      color:
                        movieDownload.status === "downloading"
                          ? "var(--red)"
                          : "#4caf50",
                    }}
                  >
                    {movieDownload.status === "downloading" ? "↓" : "✓"}
                  </span>
                ) : (
                  <DownloadIcon />
                )}
                {!movieDownload && m3u8Url && (
                  <span className="player-overlay-dot" />
                )}
                {!sourceSupportsProgress(playerSource) && (
                  <span
                    className="player-no-progress-hint"
                    title="No automatic progress tracking for this source"
                  >
                    ⚠ no tracking
                  </span>
                )}
              </button>
            )}
          </div>

          <ServerBar
            label={
              customServers
                ? (customServers.list[customServers.index]?.label ?? "Server")
                : finder.current
                  ? serverLabel(finder.current)
                  : "Server"
            }
            hint={
              finder.phase === "ready"
                ? finder.confirmed
                  ? "Playing. We'll remember this server."
                  : "Not playing? Tap Next server."
                : finder.active
                  ? "Looking for a working server"
                  : "Not playing? Choose another server."
            }
            disabled={
              customServers
                ? customServers.list.length < 2
                : finder.phase === "analysing"
            }
            onNext={
              customServers
                ? () =>
                    customServers.select(
                      (i) => (i + 1) % customServers.list.length,
                    )
                : finder.active
                  ? finder.next
                  : () => finder.pick(getNextNonAsyncSource(playerSource))
            }
            onShowAll={(rect) => {
              setMenuPos({ top: rect.bottom + 6, left: rect.left });
              setShowAfterlightMenu(false);
              setShowSourceMenu(true);
            }}
          />

          {displayPct > 0 && (
            <div className="progress-bar-row">
              <div className="progress-bar-outer">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${Math.min(displayPct, 100)}%` }}
                />
              </div>
              <span style={{ fontSize: 12, color: "var(--text3)" }}>
                {progressLabel}
              </span>
            </div>
          )}
          <div className="progress-mark-row">
            <span
              style={{ fontSize: 12, color: "var(--text3)", marginRight: 4 }}
            >
              Mark progress:
            </span>
            {[25, 50, 75, 100].map((p) => (
              <button
                key={p}
                className="btn btn-ghost"
                style={{ padding: "5px 14px", fontSize: 12 }}
                onClick={() => saveProgress(progressKey, p)}
              >
                {p}%
              </button>
            ))}
          </div>
        </div>
      )}

      {collection && onSelect && (
        <div className="section">
          <div className="section-title">{collection.name}</div>
          <div className="scroll-row">
            {collection.parts.map((part) => {
              const pk = `movie_${part.id}`;
              const isCurrent = part.id === item.id;
              return (
                <CollectionCard
                  key={part.id}
                  part={part}
                  pk={pk}
                  isCurrent={isCurrent}
                  onSelect={onSelect}
                  progress={progress[pk] || 0}
                  watched={watched}
                  onMarkWatched={onMarkWatched}
                  onMarkUnwatched={onMarkUnwatched}
                />
              );
            })}
          </div>
        </div>
      )}

      {showTrailer && trailerKey && (
        <TrailerModal
          trailerKey={trailerKey}
          title={title}
          onClose={() => setShowTrailer(false)}
        />
      )}

      {showCast && (
        <CastModal
          cast={credits.cast}
          crew={credits.crew}
          title={title}
          onClose={() => setShowCast(false)}
        />
      )}

      {showBlockedModal && (
        <BlockedStatsModal
          sessionDomains={getBlockedDomains()}
          sessionTotal={blockedSession}
          alltimeTotal={blockedAlltime}
          onClose={() => setShowBlockedModal(false)}
        />
      )}

      {showDownload && (
        <DownloadModal
          onClose={() => setShowDownload(false)}
          m3u8Url={m3u8Url}
          subtitles={interceptedSubs}
          mediaName={mediaName}
          downloaderFolder={downloaderFolder}
          setDownloaderFolder={handleSetDownloaderFolder}
          onOpenSettings={onSettings}
          onDownloadStarted={onDownloadStarted}
          mediaId={item.id}
          mediaType="movie"
          posterPath={d.poster_path}
          tmdbId={item.id}
        />
      )}
    </div>
  );
}

// ── CollectionCard ─────────────────────────────────────────────────────────
// Isolated memo'd wrapper so the onClick for each collection part is stable
// and doesn't cause MediaCard to re-render on every progress tick.
const CollectionCard = memo(function CollectionCard({
  part,
  isCurrent,
  onSelect,
  progress,
  watched,
  onMarkWatched,
  onMarkUnwatched,
}) {
  const handleClick = useCallback(() => onSelect(part), [onSelect, part]);
  return (
    <div
      style={{
        opacity: isCurrent ? 0.5 : 1,
        pointerEvents: isCurrent ? "none" : "auto",
      }}
    >
      <MediaCard
        item={part}
        onClick={handleClick}
        progress={progress}
        watched={watched}
        onMarkWatched={onMarkWatched}
        onMarkUnwatched={onMarkUnwatched}
      />
    </div>
  );
});
