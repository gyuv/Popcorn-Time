import { useEffect, useRef, useState } from "react";
import MediaCard from "./MediaCard";
import { setGamepadFocus } from "../utils/gamepadSpatialNav";
import { useSearchHistory } from "../utils/searchHistory";
import { useTitleSearch } from "../utils/useTitleSearch";

const KEYS = "abcdefghijklmnopqrstuvwxyz0123456789".split("");

/**
 * Full-screen TV search. It has its own keyboard because the system one covers
 * the results and takes the remote away from the app. The query field still
 * opens the system keyboard, which offers voice and other alphabets.
 */
export default function TvSearch({ apiKey, suggestions, onSelect, onClose, offline }) {
  const [query, setQuery] = useState("");
  const { query: shownFor, results, loading } = useTitleSearch(query, apiKey);
  const { history, add, clear } = useSearchHistory();
  const firstKeyRef = useRef(null);
  const resultsRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(
      () => setGamepadFocus(firstKeyRef.current, { scroll: false }),
      60,
    );
    return () => clearTimeout(t);
  }, []);

  // A connected keyboard types straight into the query.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      if (document.activeElement?.tagName === "INPUT") return;
      e.preventDefault();
      setQuery((q) => q + e.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const open = (item) => {
    add(query);
    onSelect(item);
    onClose();
  };

  const typing = query.trim().length > 0;
  const items = typing ? results : suggestions;
  const heading = !typing
    ? "Trending now"
    : results.length > 0
      ? `Results for "${shownFor}"`
      : loading
        ? "Searching"
        : `Nothing found for "${shownFor}"`;

  return (
    <div className="tv-search-overlay">
      <div className="tv-search-side" data-nav-zone="keyboard">
        <input
          className="tv-search-query"
          value={query}
          placeholder="Search movies and series"
          aria-label="Search. Press OK for voice or the system keyboard"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.currentTarget.blur();
            const first = resultsRef.current?.querySelector(".card");
            if (first) setGamepadFocus(first);
          }}
        />
        <div className="tv-keys">
          {KEYS.map((k, i) => (
            <button
              key={k}
              ref={i === 0 ? firstKeyRef : undefined}
              className="tv-key"
              onClick={() => setQuery((q) => q + k)}
            >
              {k}
            </button>
          ))}
          <button
            className="tv-key tv-key--wide"
            onClick={() => setQuery((q) => (q && !q.endsWith(" ") ? `${q} ` : q))}
          >
            Space
          </button>
          <button
            className="tv-key tv-key--wide"
            onClick={() => setQuery((q) => q.slice(0, -1))}
          >
            Delete
          </button>
          <button className="tv-key tv-key--wide" onClick={() => setQuery("")}>
            Clear
          </button>
        </div>
        <p className="tv-search-tip">
          For voice or other languages, go up to the search box and press OK.
        </p>
        <button
          className="tv-key tv-search-close"
          data-gamepad-close="1"
          onClick={onClose}
        >
          Close search
        </button>
      </div>

      <div className="tv-search-main" data-nav-zone="results" ref={resultsRef}>
        {!typing && history.length > 0 && (
          <div className="tv-search-recent">
            {history.slice(0, 6).map((h) => (
              <button key={h} className="tv-chip" onClick={() => setQuery(h)}>
                {h}
              </button>
            ))}
            <button className="tv-chip" onClick={clear}>
              Clear recent
            </button>
          </div>
        )}
        <h2 className="tv-shelf-title" aria-live="polite">
          {offline ? "You're offline, so search is unavailable" : heading}
        </h2>
        {!offline && (
          <div className={`cards-grid${loading ? " tv-search-stale" : ""}`}>
            {items.map((item) => (
              <MediaCard
                key={`${item.media_type}_${item.id}`}
                item={item}
                onClick={() => open(item)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
