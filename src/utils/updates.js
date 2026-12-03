// ── App Update Utilities ──────────────────────────────────────────────────────
// Centralised update-check logic. Imported by both App.jsx and SettingsPage.jsx.
//
// Binary updates are fetched strictly from Popcorn-Time's own releases so
// desktop/Android builds never overwrite Popcorn-Time with vanilla Streambert.
// Upstream Streambert is tracked separately via GitHub Actions.

export const GITHUB_REPO = "gyuv/Popcorn-Time";
export const UPSTREAM_REPO = "truelockmc/streambert";

// ── Source registry ───────────────────────────────────────────────────────────
export const UPDATE_SOURCES = {
  github: {
    id: "github",
    label: "GitHub",
    apiUrl: `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`,
    headers: { Accept: "application/vnd.github+json" },
    fallbackUrl: `https://github.com/${GITHUB_REPO}/releases/latest`,
  },
};

export const DEFAULT_UPDATE_SOURCE = "github";

// Normalise "1.3" → "1.3.0" so semver comparison works correctly
export function normaliseVersion(v) {
  const parts = String(v).replace(/^v/i, "").split(".");
  while (parts.length < 3) parts.push("0");
  return parts.slice(0, 3).map(Number);
}

// Returns true only when `a` is strictly greater than `b` (semver arrays)
export function semverGt(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

// Fetch current app version fresh each time, falling back to the Vite build
// version on Web / iOS PWA where window.electron is not present.
export async function getCurrentVersion() {
  if (typeof window !== "undefined" && window.electron?.getAppVersion) {
    try {
      const v = await window.electron.getAppVersion();
      if (v) return v;
    } catch {
      // fall through to build-time version
    }
  }
  return typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0";
}

/**
 * Check for updates against a given source (currently "github").
 * Unknown/legacy stored sources (e.g. "codeberg") fall back to DEFAULT_UPDATE_SOURCE.
 */
export async function checkForUpdates(source = DEFAULT_UPDATE_SOURCE) {
  const resolvedSource = UPDATE_SOURCES[source]
    ? source
    : DEFAULT_UPDATE_SOURCE;
  const cfg = UPDATE_SOURCES[resolvedSource];
  if (!cfg) throw new Error(`Unknown update source: ${source}`);

  const currentVersion = await getCurrentVersion();

  const res = await fetch(cfg.apiUrl, {
    headers: cfg.headers,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`${cfg.label} API error ${res.status}`);
  const releases = await res.json();

  // Skip pre-releases and drafts, only consider stable published releases
  const data = Array.isArray(releases)
    ? releases.find((r) => !r.prerelease && !r.draft)
    : null;
  if (!data) throw new Error(`No stable release found on ${cfg.label}`);

  const latestRaw = (data.tag_name || "").replace(/^v/i, "");
  const latestParts = normaliseVersion(latestRaw);
  const currentParts = normaliseVersion(currentVersion);
  const url = data.html_url || cfg.fallbackUrl;

  // Map release assets to install formats (keeping Mobile and TV APKs separate).
  const assets = {};
  for (const asset of data.assets || []) {
    const name = (asset.name || "").toLowerCase();
    const downloadUrl = asset.browser_download_url;
    if (name.endsWith(".appimage")) assets.appimage = downloadUrl;
    else if (name.endsWith(".deb")) assets.deb = downloadUrl;
    else if (name.endsWith(".exe")) assets.exe = downloadUrl;
    else if (name.endsWith(".pacman")) assets.pacman = downloadUrl;
    else if (name.endsWith(".dmg")) assets.dmg = downloadUrl;
    else if (name.endsWith(".apk")) {
      if (name.includes("mobile")) assets.apk_mobile = downloadUrl;
      else if (name.includes("tv")) assets.apk_tv = downloadUrl;
      else assets.apk = downloadUrl;
    }
  }

  return {
    source: cfg.id,
    sourceLabel: cfg.label,
    latest: latestRaw || currentVersion,
    current: currentVersion,
    url,
    changelog: data.body || "",
    assets,
    hasUpdate: latestRaw !== "" && semverGt(latestParts, currentParts),
  };
}

/**
 * Like checkForUpdates(), but if the chosen source fails (network error,
 * repo gone, API down) it automatically retries any other configured sources.
 */
export async function checkForUpdatesWithFallback(
  source = DEFAULT_UPDATE_SOURCE,
) {
  const resolvedSource = UPDATE_SOURCES[source]
    ? source
    : DEFAULT_UPDATE_SOURCE;
  try {
    const result = await checkForUpdates(resolvedSource);
    return { ...result, usedFallback: false };
  } catch (primaryErr) {
    const fallbacks = Object.keys(UPDATE_SOURCES).filter(
      (s) => s !== resolvedSource,
    );
    for (const fallback of fallbacks) {
      try {
        const result = await checkForUpdates(fallback);
        return { ...result, usedFallback: true, fallbackFrom: resolvedSource };
      } catch {
        // continue to next fallback
      }
    }
    throw primaryErr;
  }
}
