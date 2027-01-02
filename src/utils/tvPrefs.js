import { storage } from "./storage";

export const TV_PREFS_KEY = "tvPrefs";

export const PREFERRED_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi" },
  { code: "ta", label: "Tamil" },
  { code: "te", label: "Telugu" },
  { code: "ml", label: "Malayalam" },
  { code: "kn", label: "Kannada" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
];

export const DEFAULT_TV_PREFS = {
  cardStyle: "poster", // "poster" | "landscape"
  autoFullscreen: true,
  heroAutoCycle: true,
  ambient: true, // slideshow while the remote is idle
  preferredLanguages: [], // empty = all languages; e.g. ["en", "hi", "ta"]
  category: "all", // "all" | "movie" | "tv" | "anime"
  genreId: "all",
  sortBy: "popularity.desc",
  minRating: 0,
};

export function loadTvPrefs() {
  const saved = storage.get(TV_PREFS_KEY);
  if (!saved || typeof saved !== "object") return { ...DEFAULT_TV_PREFS };
  return {
    ...DEFAULT_TV_PREFS,
    ...saved,
    preferredLanguages: Array.isArray(saved.preferredLanguages)
      ? saved.preferredLanguages
      : [],
  };
}

export function saveTvPrefs(next) {
  storage.set(TV_PREFS_KEY, next);
  window.dispatchEvent(
    new CustomEvent("popcorntime:tv-prefs-changed", { detail: next }),
  );
}
