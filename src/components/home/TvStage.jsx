import { useEffect, useRef, useState } from "react";
import { PlayIcon, StarIcon, FilterIcon } from "../Icons";
import { imgUrl } from "../../utils/api";
import { GENRES } from "../../utils/discover";
import { useTitleLogo } from "../../utils/useTitleLogo";

const SETTLE_MS = 220; // moving fast along a row must not load every backdrop
const keyOf = (item) => (item ? `${item.media_type}_${item.id}` : "");
const genresOf = (item) =>
  (item.genre_ids || item.genres?.map((g) => g.id) || [])
    .map((id) => GENRES.find((g) => g.id === String(id))?.label)
    .filter(Boolean)
    .slice(0, 2)
    .join(", ");

/** Artwork that fills the screen and fades over to the next title once loaded. */
function Backdrop({ path }) {
  const [layers, setLayers] = useState([]);

  useEffect(() => {
    if (!path) return;
    const src = imgUrl(path, window.innerWidth > 2000 ? "original" : "w1280");
    const img = new Image();
    let live = true;
    img.onload = () => {
      if (live)
        setLayers((l) =>
          l[l.length - 1] === src
            ? l
            : [...l.filter((x) => x !== src).slice(-1), src],
        );
    };
    img.src = src;
    return () => {
      live = false;
    };
  }, [path]);

  return layers.map((src) => (
    <div
      key={src}
      className="tv-stage-art"
      style={{ backgroundImage: `url(${src})` }}
    />
  ));
}

/**
 * The stage above the rows. It shows whatever the remote is on, and plays the
 * spotlight reel until the viewer moves into the rows. It follows the focus by
 * itself, so moving along a row doesn't re-render every card on the page.
 */
export default function TvStage({
  slides,
  lookup,
  progressOf,
  isRestricted,
  quiet,
  active,
  autoCycle,
  apiKey,
  onSelect,
  onFilters,
  filterLabel,
}) {
  const [focus, setFocus] = useState(null); // { item } | { tile } | null = reel
  const [slide, setSlide] = useState(0);
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;

  useEffect(() => {
    let timer;
    const onFocus = (e) => {
      const el = e.detail;
      if (!el?.closest?.(".tv-home")) return;
      clearTimeout(timer);
      if (el.closest(".tv-stage")) {
        setFocus((f) => (f?.item ? f : null));
        return;
      }
      const tile = el.closest(".tool-tile, .mood-tile");
      const next = tile
        ? {
            tile: tile.querySelector("b")?.textContent || tile.textContent,
            sub:
              tile.querySelector("small")?.textContent ||
              "Movies and series to match the mood",
          }
        : { item: lookupRef.current(el) };
      if (tile || next.item) timer = setTimeout(() => setFocus(next), SETTLE_MS);
    };
    window.addEventListener("popcorntime:focus", onFocus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("popcorntime:focus", onFocus);
    };
  }, []);

  const count = slides.length;
  useEffect(() => {
    if (!active || quiet || focus || !autoCycle || count < 2) return;
    const t = setInterval(() => setSlide((i) => (i + 1) % count), 9000);
    return () => clearInterval(t);
  }, [active, quiet, focus, autoCycle, count, slide]);

  const [shown, setShown] = useState(null);
  const wanted = focus?.item || (focus?.tile ? shown : slides[slide % (count || 1)]);
  useEffect(() => {
    if (wanted && wanted !== shown) setShown(wanted);
  }, [wanted, shown]);

  const item = wanted || null;
  const hidden = item ? isRestricted(item) : false;
  const logo = useTitleLogo(quiet || focus?.tile ? null : item, apiKey);
  if (!item) return null;

  const title = item.title || item.name;
  const date = item.release_date || item.first_air_date;
  const pct = focus?.item ? progressOf(item) : 0;
  const facts = [
    item.media_type === "tv" ? "Series" : "Movie",
    date?.slice(0, 4),
    genresOf(item),
    item.original_language?.toUpperCase(),
  ].filter(Boolean);

  return (
    <section className={`tv-stage${quiet ? " tv-stage--quiet" : ""}`}>
      <Backdrop path={hidden ? null : item.backdrop_path || item.poster_path} />
      <div className="tv-stage-shade" />
      {!quiet && (
        <div className="tv-stage-info">
          {focus?.tile ? (
            <div key={focus.tile} className="tv-stage-text">
              <h1 className="tv-stage-title">{focus.tile}</h1>
              <p className="tv-stage-overview">{focus.sub}</p>
            </div>
          ) : (
            <div key={keyOf(item)} className="tv-stage-text">
              <span className="tv-stage-kicker">
                {focus
                  ? item._releaseLabel ||
                    (pct > 0 ? "Continue watching" : "")
                  : `Spotlight ${(slide % count) + 1} of ${count}`}
              </span>
              <h1 className="tv-stage-title">
                {logo && !hidden ? (
                  <img src={imgUrl(logo, "w500")} alt={title} />
                ) : (
                  title
                )}
              </h1>
              <div className="tv-stage-facts">
                {item.vote_average > 0 && (
                  <b>
                    <StarIcon size={14} /> {item.vote_average.toFixed(1)}
                  </b>
                )}
                {facts.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </div>
              {pct > 0 ? (
                <div className="tv-stage-progress">
                  <div>
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  <span>
                    {item.season != null
                      ? `S${item.season} E${item.episode}${item.episodeName ? ` · ${item.episodeName}` : ""} · `
                      : ""}
                    {Math.round(pct)}% watched
                  </span>
                </div>
              ) : null}
              <p className="tv-stage-overview">{item.overview}</p>
            </div>
          )}
          <div
            className={`tv-stage-actions${focus ? " tv-stage-actions--rest" : ""}${focus?.tile ? " tv-stage-actions--tile" : ""}`}
          >
            <button
              className="btn btn-primary tv-cta-btn"
              onClick={() => onSelect({ ...item, autoPlay: true })}
            >
              <PlayIcon /> {pct > 0 ? "Resume" : "Watch now"}
            </button>
            <button
              className="btn btn-secondary tv-cta-btn"
              onClick={() => onSelect(item)}
            >
              Details
            </button>
            <button className="btn btn-secondary tv-cta-btn" onClick={onFilters}>
              <FilterIcon size={15} /> {filterLabel}
            </button>
            {count > 1 && (
              <div className="tv-stage-reel">
                {slides.map((s, i) => (
                  <button
                    key={keyOf(s)}
                    className={
                      !focus && i === slide % count
                        ? "tv-reel-thumb tv-reel-thumb--active"
                        : "tv-reel-thumb"
                    }
                    aria-label={s.title || s.name}
                    onClick={() => {
                      setFocus(null);
                      setSlide(i);
                    }}
                  >
                    <img src={imgUrl(s.backdrop_path, "w300")} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
