import { useContext, useEffect, useRef, useState } from "react";
import { imgUrl } from "../utils/api";
import { GENRES } from "../utils/discover";
import { SavedContext } from "../utils/savedContext";
import {
  BookmarkFillIcon,
  BookmarkIcon,
  CheckIcon,
  PlayIcon,
  StarIcon,
} from "./Icons";

/** Quick look at a title: press and hold its poster on a touch screen. */
export default function PeekSheet({
  progress,
  watched,
  onSelect,
  onMarkWatched,
  onMarkUnwatched,
}) {
  const [item, setItem] = useState(null);
  const [drag, setDrag] = useState(0);
  const startY = useRef(null);
  const saved = useContext(SavedContext);

  useEffect(() => {
    const open = (e) => {
      setDrag(0);
      setItem(e.detail);
    };
    window.addEventListener("popcorntime:peek", open);
    return () => window.removeEventListener("popcorntime:peek", open);
  }, []);

  if (!item) return null;
  const close = () => setItem(null);
  const isTV = item.media_type === "tv";
  const isEpisode = isTV && item.season != null && item.episode != null;
  const key = isEpisode
    ? `tv_${item.id}_s${item.season}e${item.episode}`
    : `${isTV ? "tv" : "movie"}_${item.id}`;
  const date = item.release_date || item.first_air_date;
  const unreleased = date ? new Date(date) > new Date() : false;
  const pct = progress[key] || 0;
  const isSaved = saved?.isSaved(item);
  const genres = (item.genre_ids || [])
    .map((id) => GENRES.find((g) => g.id === String(id))?.label)
    .filter(Boolean)
    .slice(0, 2);
  const facts = [
    isEpisode
      ? `S${item.season} E${item.episode}`
      : isTV
        ? "Series"
        : "Movie",
    date?.slice(0, 4),
    ...genres,
  ].filter(Boolean);
  const art = item.backdrop_path || item.poster_path;

  return (
    <div className="peek-overlay" onClick={close}>
      <div
        className="peek-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={item.title || item.name}
        style={
          drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined
        }
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => (startY.current = e.touches[0].clientY)}
        onTouchMove={(e) => {
          if (startY.current !== null)
            setDrag(Math.max(0, e.touches[0].clientY - startY.current));
        }}
        onTouchEnd={() => {
          startY.current = null;
          if (drag > 90) close();
          else setDrag(0);
        }}
      >
        <div
          className="peek-art"
          style={art ? { backgroundImage: `url(${imgUrl(art, "w780")})` } : undefined}
        >
          <i />
        </div>
        <div className="peek-body">
          <h2>{item.title || item.name}</h2>
          <div className="peek-facts">
            {item.vote_average > 0 && (
              <b>
                <StarIcon size={13} /> {item.vote_average.toFixed(1)}
              </b>
            )}
            {facts.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
          {item.overview && <p>{item.overview}</p>}
          <div className="peek-actions">
            {!unreleased && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  close();
                  onSelect({ ...item, autoPlay: true });
                }}
              >
                <PlayIcon size={16} />{" "}
                {pct > 0 ? `Resume · ${Math.round(pct)}%` : "Watch now"}
              </button>
            )}
            <button
              className="btn btn-secondary"
              onClick={() => {
                close();
                onSelect(item);
              }}
            >
              Details
            </button>
          </div>
          <div className="peek-actions">
            {saved && (
              <button
                className="btn btn-ghost"
                aria-pressed={!!isSaved}
                onClick={() => saved.toggle(item)}
              >
                {isSaved ? <BookmarkFillIcon size={16} /> : <BookmarkIcon size={16} />}{" "}
                {isSaved ? "Saved" : "Save"}
              </button>
            )}
            {(!isTV || isEpisode) && !unreleased && (
              <button
                className="btn btn-ghost"
                onClick={() =>
                  watched[key] ? onMarkUnwatched(key) : onMarkWatched(key)
                }
              >
                <CheckIcon size={15} />{" "}
                {watched[key] ? "Watched" : "Mark watched"}
              </button>
            )}
            <button className="btn btn-ghost" data-gamepad-close="1" onClick={close}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
