// ── KPM (koreanpornmovie.com) Consolidated CC Catalog & Stream Resolver ──────

const KPM_BASE = "https://koreanpornmovie.com";
const _kpmCatalogCache = new Map();
const _kpmStreamCache = new Map();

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

function parseKpmArticles(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const articles = Array.from(doc.querySelectorAll("article.thumb-block"));
  const seen = new Set();
  const items = [];

  for (const art of articles) {
    const a = art.querySelector("a[href]");
    const href = a?.getAttribute("href") || "";
    if (!href || !href.startsWith(KPM_BASE)) continue;
    const postId =
      art.getAttribute("data-post-id") ||
      href.replace(/\/+$/, "").split("/").pop();
    if (!postId || seen.has(postId)) continue;
    seen.add(postId);

    const img = art.querySelector("img");
    const thumb =
      art.getAttribute("data-main-thumb") ||
      img?.getAttribute("data-src") ||
      img?.getAttribute("src") ||
      null;
    const rawTitle =
      a.getAttribute("title") ||
      art.querySelector(".entry-header span")?.textContent ||
      img?.getAttribute("alt") ||
      postId;
    const title = decodeHtml(rawTitle).trim();
    const yearMatch = title.match(/\((\d{4})\)/);

    items.push({
      id: `kpm_${postId}`,
      kpmId: postId,
      kpmUrl: href,
      isKpm: true,
      media_type: "movie",
      title,
      name: title,
      poster_path: thumb,
      backdrop_path: thumb,
      overview: "KPM Consolidated · CC",
      vote_average: 0,
      release_date: yearMatch ? `${yearMatch[1]}-01-01` : "",
    });
  }

  return items;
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
  if (!proxyRes.ok) throw new Error(`KPM HTTP ${proxyRes.status}`);
  return await proxyRes.text();
}

export async function fetchKpmCatalog(page = 1) {
  if (_kpmCatalogCache.has(page)) return _kpmCatalogCache.get(page);
  const url = page <= 1 ? `${KPM_BASE}/` : `${KPM_BASE}/page/${page}/`;
  const html = await fetchHtml(url);
  const items = parseKpmArticles(html);
  _kpmCatalogCache.set(page, items);
  return items;
}

export async function searchKpmByTitle(title) {
  const clean = String(title || "")
    .replace(/\(\d{4}\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return [];
  const url = `${KPM_BASE}/?s=${encodeURIComponent(clean)}`;
  try {
    const html = await fetchHtml(url);
    return parseKpmArticles(html);
  } catch {
    return [];
  }
}

function extractStreamFromHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const streams = [];

  // 1. Direct <video> / <source> in main doc
  for (const el of doc.querySelectorAll("video source[src], video[src]")) {
    const src = el.getAttribute("src") || "";
    if (/^https?:\/\//i.test(src)) {
      streams.push({ id: `kpm_s_${streams.length}`, label: "KPM Direct", embedUrl: src });
    }
  }

  // 2. <iframe srcdoc="..."> containing <video><source src="...">
  for (const ifr of doc.querySelectorAll("iframe[srcdoc]")) {
    const srcdoc = ifr.getAttribute("srcdoc") || "";
    const inner = new DOMParser().parseFromString(srcdoc, "text/html");
    for (const el of inner.querySelectorAll("video source[src], video[src], iframe[src]")) {
      const src = el.getAttribute("src") || "";
      if (/^https?:\/\//i.test(src)) {
        streams.push({ id: `kpm_s_${streams.length}`, label: "KPM Stream", embedUrl: src });
      }
    }
  }

  // 3. External <iframe src="...">
  for (const ifr of doc.querySelectorAll("iframe[src]")) {
    const src = ifr.getAttribute("src") || "";
    if (/^https?:\/\//i.test(src) && !src.includes("a.magsrv.com")) {
      streams.push({ id: `kpm_s_${streams.length}`, label: "KPM Embed", embedUrl: src });
    }
  }

  return streams;
}

export async function fetchKpmServers(kpmUrl) {
  if (!kpmUrl) return [];
  if (_kpmStreamCache.has(kpmUrl)) return _kpmStreamCache.get(kpmUrl);
  const html = await fetchHtml(kpmUrl);
  const streams = extractStreamFromHtml(html);
  if (streams.length > 0) _kpmStreamCache.set(kpmUrl, streams);
  return streams;
}
