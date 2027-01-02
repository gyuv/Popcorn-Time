// Home "browse" state lives in the shared tvPrefs store, so the navigation bar,
// the filter bar and the tool tiles all drive the same filters.
import { loadTvPrefs, saveTvPrefs } from "./tvPrefs";

export const EMPTY_FILTERS = {
  category: "all",
  genreId: "all",
  sortBy: "popularity.desc",
  minRating: 0,
};

export function setBrowseFilters(patch) {
  const next = { ...loadTvPrefs(), ...patch };
  saveTvPrefs(next);
  return next;
}

/** Moods are shortcuts onto the existing genre filter. */
export const MOODS = [
  { genreId: "53", label: "Edge of your seat", hue: 8 },
  { genreId: "35", label: "Need a laugh", hue: 44 },
  { genreId: "878", label: "Bend my mind", hue: 265 },
  { genreId: "10749", label: "Date night", hue: 335 },
  { genreId: "27", label: "Lights off", hue: 355 },
  { genreId: "12", label: "Take me away", hue: 165 },
  { genreId: "16", label: "Animated", hue: 205 },
  { genreId: "80", label: "Crime files", hue: 225 },
];
