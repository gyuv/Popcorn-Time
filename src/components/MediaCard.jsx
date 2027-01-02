import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useContext,
  memo,
} from "react";
import { imgUrl, isAnimeContent } from "../utils/api";
import { isAndroidTv } from "../utils/platform";
import { SavedContext } from "../utils/savedContext";
import { useLongPress } from "../utils/useLongPress";
import {
  PlayIcon,
  FilmIcon,
  TVIcon,
  WatchedIcon,
  RatingShieldIcon,
  RatingLockIcon,
  LockIcon,
  CheckIcon,
  CalendarIcon,
  StarIcon,
  BookmarkIcon,
  BookmarkFillIcon,
} from "./Icons";

const MediaCard = memo(function MediaCard({
  item,
  onClick,
  progress,
  watched,
  onMarkWatched,
  onMarkUnwatched,
  ageRating,
  restricted,
  landscape = false,
  isContinue = false,
  upcomingBadge = null,
}) {
  // On TV a second focus target inside each card would slow D-pad browsing.
  const savedApi = useContext(SavedContext);
  const showSave = savedApi && !isAndroidTv();
  const isSaved = showSave && savedApi.isSaved(item);
  const title = item.title || item.name;
  const year = (item.release_date || item.first_air_date || "").slice(0, 4) ||
    item.year ||
    "";
  const isTV = item.media_type === "tv";
  const isAnime = isAnimeContent(item);

  // Unreleased detection
  const rawDate = item.release_date || item.first_air_date;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isUnreleased = rawDate ? new Date(rawDate) > today : false;

  // Build watched key for TV cards from Continue Watching we get season/episode
  const watchedKey = isTV
    ? item.season != null && item.episode != null
      ? `tv_${item.id}_s${item.season}e${item.episode}`
      : `tv_${item.id}`
    : `movie_${item.id}`;

  const isWatched = !!watched?.[watchedKey];

  // Context menu state
  const [menu, setMenu] = useState(null); // { x, y }
  const menuRef = useRef(null);

  // For TV series cards without a specific episode, watched marking is disabled
  const canMarkWatched = !isTV || (item.season != null && item.episode != null);

  const hold = useLongPress(() =>
    window.dispatchEvent(new CustomEvent("popcorntime:peek", { detail: item })),
  );
  const openMenu = useCallback(
    (e) => {
      // A long press on a touch screen opens the quick look instead.
      const pointer = e.nativeEvent.pointerType;
      if (pointer ? pointer !== "mouse" : matchMedia("(hover: none)").matches) {
        e.preventDefault();
        return;
      }
      if (!canMarkWatched || isUnreleased) return; // no context menu for whole series
      e.preventDefault();
      e.stopPropagation();
      setMenu({ x: e.clientX, y: e.clientY });
    },
    [canMarkWatched, isUnreleased],
  );

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("contextmenu", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
    };
  }, [menu]);

  const handleMarkWatched = (e) => {
    e.stopPropagation();
    onMarkWatched?.(watchedKey);
    setMenu(null);
  };
  const handleMarkUnwatched = (e) => {
    e.stopPropagation();
    onMarkUnwatched?.(watchedKey);
    setMenu(null);
  };

  return (
    <>
      <div
        className={`card${landscape ? " card--landscape" : ""}${isWatched ? " ep-watched" : ""}${isUnreleased ? " card--unreleased" : ""}`}
        data-card-key={`${isTV ? "tv" : "movie"}_${item.id}`}
        onClick={onClick}
        onContextMenu={openMenu}
        {...(isAndroidTv() ? null : hold)}
      >
        <div className="card-poster">
          {(landscape ? item.backdrop_path || item.poster_path : item.poster_path) ? (
            <img
              src={imgUrl(
                landscape
                  ? item.backdrop_path || item.poster_path
                  : item.poster_path,
                landscape ? "w780" : "w342",
              )}
              alt={title}
              loading="lazy"
            />
          ) : (
            <div className="no-poster">
              {isTV ? <TVIcon /> : <FilmIcon />}
              <span style={{ fontSize: 10, color: "var(--text3)" }}>
                No Image
              </span>
            </div>
          )}
          {item.vote_average > 0 && (
            <div className="card-score">
              <StarIcon size={11} /> {item.vote_average.toFixed(1)}
            </div>
          )}
          {ageRating && (
            <div
              className={`card-age-badge${restricted ? " card-age-badge--restricted" : ""}`}
            >
              {restricted ? (
                <RatingLockIcon size={9} />
              ) : (
                <RatingShieldIcon size={9} />
              )}
              {ageRating}
            </div>
          )}

          <div className="card-overlay">
            {isUnreleased ? (
              <div className="card-unreleased-overlay">
                <span className="card-unreleased-label">
                  <LockIcon size={12} /> Unreleased
                </span>
              </div>
            ) : (
              <div className="card-play">
                <PlayIcon size={20} />
              </div>
            )}
          </div>
          {!isUnreleased && isContinue && !isWatched && (
            <div className="card-resume-pill">
              <PlayIcon size={11} />
              <span>
                Resume{progress > 0 ? ` · ${Math.min(progress, 100)}%` : ""}
              </span>
            </div>
          )}
          {(upcomingBadge || item._releaseLabel) && !(isContinue && !isWatched) && (
            <div className="card-upcoming-pill">
              <CalendarIcon size={10} />
              <span>{upcomingBadge || item._releaseLabel}</span>
            </div>
          )}
          {!isUnreleased && progress > 0 && !isWatched && (
            <div className="card-progress">
              <div
                className="card-progress-fill"
                style={{ width: `${Math.min(progress, 100)}%` }}
              />
            </div>
          )}
          {!isUnreleased && isWatched && (
            <div className="card-watched-badge">
              <WatchedIcon size={26} />
            </div>
          )}
        </div>
        <div className="card-info">
          <div className="card-title" title={title}>
            {title}
          </div>
          <div className="card-year">
            {isTV && item.season != null && item.episode != null
              ? `S${item.season}E${item.episode}${item.episodeName ? ` · ${item.episodeName}` : ""}`
              : [year, isTV ? "Series" : "Movie"].filter(Boolean).join(" · ")}
          </div>
        </div>
        {(isUnreleased || isAnime) && (
          <span
            className={`card-badge${isUnreleased ? " card-badge--unreleased" : " card-badge--anime"}`}
          >
            {isUnreleased ? "SOON" : "ANIME"}
          </span>
        )}
        {showSave && (
          <button
            className={`card-save${isSaved ? " card-save--on" : ""}`}
            aria-pressed={isSaved}
            aria-label={
              isSaved ? `Remove ${title} from my list` : `Save ${title} to my list`
            }
            onClick={(e) => {
              e.stopPropagation();
              savedApi.toggle(item);
            }}
          >
            {isSaved ? <BookmarkFillIcon size={16} /> : <BookmarkIcon size={16} />}
          </button>
        )}
      </div>

      {menu && (
        <div
          ref={menuRef}
          className="context-menu"
          style={{ top: menu.y, left: menu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          {isWatched ? (
            <button className="context-menu-item" onClick={handleMarkUnwatched}>
              ↩ Mark as Unwatched
            </button>
          ) : (
            <button className="context-menu-item" onClick={handleMarkWatched}>
              <CheckIcon size={13} /> Mark as Watched
            </button>
          )}
        </div>
      )}
    </>
  );
});
export default MediaCard;
