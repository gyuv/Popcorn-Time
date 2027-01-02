// ── Home Page Layout Utilities ────────────────────────────────────────────────
// Shared between SettingsPage (editing) and HomePage (reading).

import { storage } from "./storage";

export const HOME_ROWS = [
  { id: "continue", label: "Continue Watching" },
  { id: "latestMovies", label: "Latest Movies" },
  { id: "recommended", label: "Recommended for You" },
  { id: "trendingMovies", label: "Trending Movies" },
  { id: "trendingTV", label: "Trending Series" },
  { id: "topRated", label: "Top Rated" },
];

const DEFAULT_ROW_ORDER = HOME_ROWS.map((r) => r.id);
const DEFAULT_ROW_VISIBLE = Object.fromEntries(
  HOME_ROWS.map((r) => [r.id, true]),
);

export function loadHomeLayout() {
  const savedOrder = storage.get("homeRowOrder");
  const savedVisible = storage.get("homeRowVisible");
  const knownIds = new Set(HOME_ROWS.map((r) => r.id));

  let order;
  if (savedOrder) {
    order = savedOrder.filter((id) => knownIds.has(id));
    for (const id of DEFAULT_ROW_ORDER) {
      if (order.includes(id)) continue;
      if (id === "latestMovies") {
        const recIdx = order.indexOf("recommended");
        if (recIdx !== -1) order.splice(recIdx, 0, id);
        else order.unshift(id);
      } else {
        order.push(id);
      }
    }
  } else {
    order = DEFAULT_ROW_ORDER;
  }

  const visible = savedVisible
    ? { ...DEFAULT_ROW_VISIBLE, ...savedVisible }
    : DEFAULT_ROW_VISIBLE;

  return { order, visible };
}

export function saveHomeLayout(order, visible) {
  storage.set("homeRowOrder", order);
  storage.set("homeRowVisible", visible);
}

/** How Home rows are drawn. */
export const ROW_STYLES = [
  { id: "shelf", label: "Shelves", desc: "Side-scrolling posters" },
  { id: "spotlight", label: "Spotlight", desc: "One big scene, then posters" },
  { id: "mosaic", label: "Mosaic", desc: "Scenes in mixed sizes" },
  { id: "filmstrip", label: "Film strip", desc: "Frames on a reel of film" },
  { id: "carousel", label: "3D carousel", desc: "One poster in focus" },
  { id: "list", label: "Grid", desc: "Everything at once" },
];

/** One of ROW_STYLES, "shelf" by default. */
export function loadHomeViewMode() {
  const saved = storage.get("homeViewMode");
  return ROW_STYLES.some((s) => s.id === saved) ? saved : "shelf";
}

export function saveHomeViewMode(mode) {
  storage.set("homeViewMode", mode);
}

export function loadStartPage() {
  return storage.get("startPage") || "home";
}
