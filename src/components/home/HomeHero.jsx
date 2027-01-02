import { useState, useEffect, useRef, useContext } from "react";
import { imgUrl, tmdbFetch } from "../../utils/api";
import { SavedContext } from "../../utils/savedContext";
import {
  ArrowUpRightIcon,
  BookmarkFillIcon,
  BookmarkIcon,
  InfoIcon,
  PauseIcon,
  PlayIcon,
  StarIcon,
} from "../Icons";
import { GENRES } from "../../utils/discover";

const SLIDE_MS = 8000;

const slideKey = (s) => `${s.media_type}_${s.id}`;

/** Title artwork for a slide; `undefined` while loading, `null` if none. */
function useTitleLogo(slide, apiKey) {
  const [logos, setLogos] = useState({});
  const key = slide ? slideKey(slide) : null;
  const needed = key && !(key in logos);

  useEffect(() => {
    if (!needed || !apiKey) return;
    const ctrl = new AbortController();
    const type = slide.media_type === "tv" ? "tv" : "movie";
    tmdbFetch(
      `/${type}/${slide.id}/images?include_image_language=en,null`,
      apiKey,
      { signal: ctrl.signal },
    )
      .then((d) => {
        const logo = (d.logos || []).find((l) => l.iso_639_1 === "en");
        setLogos((m) => ({ ...m, [key]: logo?.file_path || null }));
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLogos((m) => ({ ...m, [key]: null }));
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, key, apiKey]);

  return key ? logos[key] : null;
}

export default function HomeHero({
  slides,
  active,
  autoCycle,
  apiKey,
  onSelect,
}) {
  const saved = useContext(SavedContext);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  const touchX = useRef(null);
  const count = slides.length;
  const current = count ? index % count : 0;
  const slide = slides[current];
  const logo = useTitleLogo(slide, apiKey);

  const reducedMotion =
    document.body.classList.contains("no-anim") ||
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const canCycle = autoCycle && !reducedMotion && count > 1;
  const running = canCycle && active && !paused && !hidden;

  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (!running) return;
    // Warm the next backdrop so the crossfade never flashes an empty frame.
    const next = slides[(current + 1) % count];
    if (next) new Image().src = backdropFor(next);
    const t = setTimeout(() => setIndex((current + 1) % count), SLIDE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, current, count]);

  if (!slide) return null;

  const title = slide.title || slide.name;
  const year = (slide.release_date || slide.first_air_date || "").slice(0, 4);
  const genres = (slide.genre_ids || [])
    .map(
      (id) =>
        GENRES.find((g) => g.id === String(id) || g.tvId === String(id))?.label,
    )
    .filter((g, i, a) => g && a.indexOf(g) === i)
    .slice(0, 2);
  const isSaved = saved?.isSaved(slide);

  const onTouchEnd = (e) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 48 && count > 1)
      setIndex((current + (dx < 0 ? 1 : -1) + count) % count);
  };

  return (
    <section
      className="home-hero"
      aria-roledescription="carousel"
      aria-label="Featured this week"
      onTouchStart={(e) => {
        // Swiping the reel scrolls it; only the artwork changes slides.
        touchX.current = e.target.closest(".hero-reel")
          ? null
          : e.touches[0].clientX;
      }}
      onTouchEnd={onTouchEnd}
    >
      <div className="hero-art" aria-hidden="true">
        <img key={slideKey(slide)} src={backdropFor(slide)} alt="" />
      </div>
      {/* Ambient light: the artwork, blurred, spilling onto the page below. */}
      <div
        className="hero-ambient"
        aria-hidden="true"
        style={{
          backgroundImage: `url(${imgUrl(slide.backdrop_path, "w300")})`,
        }}
      />

      <div className="hero-body">
        <div className="hero-copy" key={slideKey(slide)}>
          <span className="hero-tag">
            #{current + 1} trending{" "}
            {slide.media_type === "tv" ? "series" : "movie"}
          </span>
          <h1 className={`hero-name${logo ? " hero-name--logo" : ""}`}>
            {logo ? <img src={imgUrl(logo, "w500")} alt={title} /> : title}
          </h1>
          <div className="hero-facts">
            {slide.vote_average > 0 && (
              <span className="hero-score">
                <StarIcon /> {slide.vote_average.toFixed(1)}
              </span>
            )}
            {year && <span>{year}</span>}
            {genres.map((g) => (
              <span key={g}>{g}</span>
            ))}
            {slide.original_language && (
              <span>{slide.original_language.toUpperCase()}</span>
            )}
          </div>
          <p className="hero-text">{slide.overview}</p>
          <div className="hero-cta">
            <button
              className="btn btn-primary"
              onClick={() => onSelect({ ...slide, autoPlay: true })}
            >
              Watch now <ArrowUpRightIcon size={17} />
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => onSelect(slide)}
            >
              <InfoIcon size={18} /> Details
            </button>
            {saved && (
              <button
                className="btn btn-secondary btn-round"
                onClick={() => saved.toggle(slide)}
                aria-pressed={isSaved}
                aria-label={isSaved ? "Remove from my list" : "Add to my list"}
              >
                {isSaved ? <BookmarkFillIcon /> : <BookmarkIcon />}
              </button>
            )}
          </div>
        </div>

        {count > 1 && (
          <div className="hero-reel">
            {canCycle && (
              <button
                className="hero-pause"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Play slideshow" : "Pause slideshow"}
              >
                {paused ? <PlayIcon size={15} /> : <PauseIcon size={17} />}
              </button>
            )}
            <span className="hero-counter" aria-hidden="true">
              <b>{String(current + 1).padStart(2, "0")}</b> /{" "}
              {String(count).padStart(2, "0")}
            </span>
            {slides.map((s, i) => (
              <button
                key={slideKey(s)}
                className={`hero-thumb${i === current ? " hero-thumb--active" : ""}`}
                onClick={() => setIndex(i)}
                aria-label={s.title || s.name}
                aria-current={i === current}
              >
                <img src={imgUrl(s.backdrop_path, "w300")} alt="" />
                {i === current && running && (
                  <i style={{ animationDuration: `${SLIDE_MS}ms` }} />
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** Smallest backdrop that still looks sharp on this screen. */
function backdropFor(slide) {
  const px = window.innerWidth * Math.min(window.devicePixelRatio || 1, 2);
  const size = px <= 800 ? "w780" : px <= 2000 ? "w1280" : "original";
  return imgUrl(slide.backdrop_path, size);
}
