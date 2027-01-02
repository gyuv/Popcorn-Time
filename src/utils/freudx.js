// ── Freudx (CC Category) Catalog & Streaming Server Resolver ─────────────────

const FREUDX_BASE = "https://www.freudx.xyz";
const _catalogCache = new Map();
const _serverCache = new Map();

function toAbsUrl(src) {
  if (!src) return null;
  if (/^https?:\/\//i.test(src)) return src;
  return `${FREUDX_BASE}${src.startsWith("/") ? "" : "/"}${src}`;
}

function decodeHtml(str) {
  if (!str) return "";
  try {
    const txt = document.createElement("textarea");
    txt.innerHTML = str;
    return txt.value;
  } catch {
    return str;
  }
}

async function fetchHtml(url) {
  try {
    const res = await fetch(url);
    if (res.ok) return await res.text();
  } catch {
    // Browser CORS fallback
  }
  const proxyRes = await fetch(
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  );
  if (!proxyRes.ok) throw new Error(`Freudx HTTP ${proxyRes.status}`);
  return await proxyRes.text();
}

export async function fetchFreudxCatalog(page = 1) {
  if (_catalogCache.has(page)) return _catalogCache.get(page);

  const url =
    page <= 1
      ? `${FREUDX_BASE}/movies/all/newest.html`
      : `${FREUDX_BASE}/movies/all/newest/${page}.html`;

  const html = await fetchHtml(url);

  const doc = new DOMParser().parseFromString(html, "text/html");
  const anchors = Array.from(
    doc.querySelectorAll('a.poster[href*="/movie/"], a.poster[href*="/serie/"]'),
  );

  const seen = new Set();
  const items = [];

  for (const a of anchors) {
    const href = a.getAttribute("href") || "";
    const match = href.match(/^\/(movie|serie)\/(\d+)\/([^/]+)\.html/i);
    if (!match) continue;
    const [, kind, fid, slug] = match;
    const key = `${kind}_${fid}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const img = a.querySelector("img");
    const rawTitle =
      a.getAttribute("title") ||
      img?.getAttribute("alt") ||
      slug.replace(/-/g, " ");
    const title = decodeHtml(rawTitle).trim();
    const posterUrl = toAbsUrl(
      img?.getAttribute("data-src") || img?.getAttribute("src"),
    );

    items.push({
      id: `freudx_${key}`,
      freudxId: fid,
      freudxKind: kind,
      freudxSlug: slug,
      freudxUrl: toAbsUrl(href),
      isFreudx: true,
      media_type: "movie",
      title,
      name: title,
      poster_path: posterUrl,
      backdrop_path: posterUrl,
      overview: `Freudx CC · ${kind === "serie" ? "Series" : "Movie"}`,
      vote_average: 0,
      release_date: "",
    });
  }

  // Also include homepage featured items if page 1 movies list was empty
  if (items.length === 0 && page <= 1) {
    const homeRes = await fetch(`${FREUDX_BASE}/`);
    if (homeRes.ok) {
      const homeHtml = await homeRes.text();
      const homeDoc = new DOMParser().parseFromString(homeHtml, "text/html");
      for (const a of homeDoc.querySelectorAll(
        'a.poster[href*="/movie/"], a.poster[href*="/serie/"]',
      )) {
        const href = a.getAttribute("href") || "";
        const match = href.match(/^\/(movie|serie)\/(\d+)\/([^/]+)\.html/i);
        if (!match) continue;
        const [, kind, fid, slug] = match;
        const key = `${kind}_${fid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const img = a.querySelector("img");
        const title = decodeHtml(
          a.getAttribute("title") || slug.replace(/-/g, " "),
        ).trim();
        const posterUrl = toAbsUrl(
          img?.getAttribute("data-src") || img?.getAttribute("src"),
        );
        items.push({
          id: `freudx_${key}`,
          freudxId: fid,
          freudxKind: kind,
          freudxSlug: slug,
          freudxUrl: toAbsUrl(href),
          isFreudx: true,
          media_type: "movie",
          title,
          name: title,
          poster_path: posterUrl,
          backdrop_path: posterUrl,
          overview: `Freudx CC · ${kind === "serie" ? "Series" : "Movie"}`,
          vote_average: 0,
          release_date: "",
        });
      }
    }
  }

  _catalogCache.set(page, items);
  return items;
}

async function extractIframeFromPlayerPage(playerUrl) {
  const html = await fetchHtml(playerUrl);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const iframe = doc.querySelector("iframe[src]");
  const iframeSrc = iframe?.getAttribute("src") || "";
  if (iframeSrc && /^https?:\/\//i.test(iframeSrc)) {
    return { embedUrl: iframeSrc, doc };
  }
  const sourceEl = doc.querySelector("video source[src], video[src]");
  const videoSrc = sourceEl?.getAttribute("src") || "";
  if (videoSrc && /^https?:\/\//i.test(videoSrc)) {
    return { embedUrl: videoSrc, doc };
  }
  return { embedUrl: null, doc };
}

export async function fetchFreudxServers(freudxUrl) {
  if (!freudxUrl) return [];
  if (_serverCache.has(freudxUrl)) return _serverCache.get(freudxUrl);

  const pageHtml = await fetchHtml(freudxUrl);
  const pageDoc = new DOMParser().parseFromString(pageHtml, "text/html");

  const playAnchor =
    pageDoc.querySelector("#play-movie-btn[href]") ||
    pageDoc.querySelector('a[href*="/player/"]');
  const firstPlayerHref = playAnchor?.getAttribute("href");
  if (!firstPlayerHref) return [];

  const firstPlayerUrl = toAbsUrl(firstPlayerHref);
  const firstParsed = await extractIframeFromPlayerPage(firstPlayerUrl);
  if (!firstParsed) return [];

  const sourceAnchors = Array.from(
    firstParsed.doc.querySelectorAll("a.source-btn[href]"),
  ).filter((a) => {
    const href = a.getAttribute("href") || "";
    const target = a.getAttribute("target") || "";
    return href.startsWith("/player/") && target !== "_blank";
  });

  if (sourceAnchors.length === 0 && firstParsed.embedUrl) {
    const single = [
      {
        id: "freudx_0",
        label: "Freudx Server 1",
        embedUrl: firstParsed.embedUrl,
      },
    ];
    _serverCache.set(freudxUrl, single);
    return single;
  }

  const resolved = await Promise.all(
    sourceAnchors.map(async (a, idx) => {
      const href = a.getAttribute("href") || "";
      const absUrl = toAbsUrl(href);
      const label = (a.textContent || `Server ${idx + 1}`).trim();
      const id = `freudx_${a.getAttribute("alt") || idx}`;
      if (absUrl === firstPlayerUrl && firstParsed.embedUrl) {
        return { id, label, embedUrl: firstParsed.embedUrl };
      }
      try {
        const parsed = await extractIframeFromPlayerPage(absUrl);
        if (parsed?.embedUrl) {
          return { id, label, embedUrl: parsed.embedUrl };
        }
      } catch {
        // skip unreachable server
      }
      return null;
    }),
  );

  const servers = resolved.filter(Boolean);
  // Prefer Byse/LuLu over DDoS-Guard-protected VOE when available
  servers.sort((a, b) => {
    const aVoe = /voe/i.test(a.label) ? 1 : 0;
    const bVoe = /voe/i.test(b.label) ? 1 : 0;
    return aVoe - bVoe;
  });
  if (servers.length === 0 && firstParsed.embedUrl) {
    servers.push({
      id: "freudx_0",
      label: "Freudx Server 1",
      embedUrl: firstParsed.embedUrl,
    });
  }
  if (servers.length > 0) _serverCache.set(freudxUrl, servers);
  return servers;
}
