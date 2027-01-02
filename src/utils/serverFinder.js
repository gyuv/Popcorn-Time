// ── Automatic server selection: ranking, probing and learning ────────────────
// A server is addressed by one flat key: "vidfast" or "afterlight:cinesrc".
import {
  AFTERLIGHT_SERVERS,
  NON_ANIME_DEFAULT_SOURCE,
  PLAYER_SOURCES,
} from "./api";
import { storage } from "./storage";

const HEALTH_KEY = "serverHealth";
const TITLE_KEY = "serverByTitle";
const MAX_TITLES = 200;
const HALF_LIFE_MS = 3 * 24 * 60 * 60 * 1000;

// Servers built around one language other than English. They still get tried,
// but last, unless the title itself is in that language.
const REGIONAL = {
  devideosrc: "de",
  frembed: "fr",
  kinohub: "ru",
  "afterlight:moviemaster": "es",
  "afterlight:embedmovies": "pt",
  "afterlight:anicloud": "fr",
};

// Adult-only sources are left out: they may only be opened by hand.
const SERVERS = PLAYER_SOURCES.filter(
  (s) => !s.async && !s.isKpmSource,
).flatMap((s) =>
  s.id === "afterlight"
    ? AFTERLIGHT_SERVERS.map((a) => ({
        key: `afterlight:${a.id}`,
        label: a.label,
        multi: /multi/i.test(a.note || ""),
        origin: new URL(a.movieUrl(1)).origin,
      }))
    : [
        {
          key: s.id,
          label: s.label,
          multi: /multi/i.test(s.note || ""),
          anime: !!s.supportsAnime || /anime/i.test(s.note || ""),
          movieOnly: !!s.movieOnly,
          origin: new URL(s.movieUrl(1)).origin,
        },
      ],
);

export const serverLabel = (key) =>
  SERVERS.find((s) => s.key === key)?.label || key;

// ── What we have learned ─────────────────────────────────────────────────────

const readScore = (health, key) => {
  const h = health[key];
  if (!h) return 0;
  // Old results fade, so a server that was down last week gets a fresh chance.
  return h.s * Math.pow(0.5, (Date.now() - h.t) / HALF_LIFE_MS);
};

export function recordServer(key, worked) {
  const health = storage.get(HEALTH_KEY) || {};
  const s = readScore(health, key) + (worked ? 20 : -25);
  health[key] = { s: Math.max(-75, Math.min(60, s)), t: Date.now() };
  storage.set(HEALTH_KEY, health);
}

export const getTitleServer = (titleKey) =>
  (storage.get(TITLE_KEY) || {})[titleKey] || null;

export function setTitleServer(titleKey, key) {
  const map = storage.get(TITLE_KEY) || {};
  // Re-insert so the oldest titles are the first to be dropped.
  delete map[titleKey];
  if (key) map[titleKey] = key;
  const keys = Object.keys(map);
  keys.slice(0, Math.max(0, keys.length - MAX_TITLES)).forEach((k) => {
    delete map[k];
  });
  storage.set(TITLE_KEY, map);
}

// ── Ranking ──────────────────────────────────────────────────────────────────

/**
 * Servers that can play this title, best first.
 * @param {Object<string, {online: boolean, ms: number}>} probes
 */
export function rankServers({
  isMovie,
  isAnime,
  language,
  wantsMultiAudio,
  titleKey,
  probes = {},
}) {
  const health = storage.get(HEALTH_KEY) || {};
  const remembered = getTitleServer(titleKey);
  const preferred = storage.get("playerSource") || NON_ANIME_DEFAULT_SOURCE;
  const score = (s, index) => {
    let n = -index + readScore(health, s.key);
    if (s.key === remembered) n += 1000;
    if (s.key.split(":")[0] === preferred) n += 15;
    if (isAnime && s.anime) n += 40;
    if (wantsMultiAudio && s.multi) n += 12;
    const region = REGIONAL[s.key];
    if (region) n += region === language ? 10 : -120;
    const p = probes[s.key];
    if (p?.online) n += Math.max(0, 15 - p.ms / 100);
    if (p && !p.online) n -= 5000;
    return n;
  };
  return SERVERS.filter((s) => isMovie || !s.movieOnly)
    .map((s, i) => ({ key: s.key, label: s.label, n: score(s, i) }))
    .sort((a, b) => b.n - a.n)
    .map(({ key, label }) => ({ key, label }));
}

/**
 * Is the server answering at all? The response is opaque across origins, so
 * this finds dead or blocked hosts and measures speed. It cannot tell whether
 * the server has this title.
 */
export async function probeServer(key, signal, timeoutMs = 3000) {
  const server = SERVERS.find((s) => s.key === key);
  const started = performance.now();
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    await fetch(`${server.origin}/`, {
      mode: "no-cors",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: ctrl.signal,
    });
    return { online: true, ms: performance.now() - started };
  } catch {
    return { online: false, ms: timeoutMs };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

// ── Playback evidence ────────────────────────────────────────────────────────

const PLAYING_EVENTS = /^(play|playing|timeupdate|time|progress)$/i;

/**
 * Read a postMessage sent by an embedded player.
 * @returns {"playing"|"error"|null} null when the message says nothing useful
 */
export function readPlayerMessage(raw) {
  let msg = raw;
  if (typeof msg === "string") {
    if (msg.length > 20000 || msg[0] !== "{") return null;
    try {
      msg = JSON.parse(msg);
    } catch {
      return null;
    }
  }
  if (!msg || typeof msg !== "object") return null;
  const body = msg.data && typeof msg.data === "object" ? msg.data : msg;
  const event = String(body.event || body.type || msg.event || "");
  const time = Number(body.currentTime ?? body.time ?? body.position);
  const duration = Number(body.duration);
  if (duration > 0 && (time > 0 || PLAYING_EVENTS.test(event)))
    return "playing";
  if (/^(error|player[-_:]?error)$/i.test(event)) return "error";
  return null;
}

/** Runs inside the player page where the platform allows it (not on the web). */
export const buildPlaybackCheckScript = (findVideoExpr) => `(() => {
  const v = ${findVideoExpr};
  if (v && v.error) return 'error';
  if (v && v.duration > 0 && v.readyState >= 2) return 'playing';
  const text = ((document.body && document.body.innerText) || '').trim();
  if (!v && text.length < 400 &&
      /(not found|no (sources?|streams?|servers?) (found|available)|unavailable|does ?n.t exist|\\b404\\b|\\b50[234]\\b)/i.test(text)) return 'error';
  return null;
})()`;
