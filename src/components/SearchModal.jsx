import { useEffect, useRef, useState } from "react";
import MediaCard from "./MediaCard";
import TvSearch from "./TvSearch";
import { SearchIcon, CloseIcon } from "./Icons";
import { isAndroidTv } from "../utils/platform";
import { useSearchHistory } from "../utils/searchHistory";
import { useTitleSearch } from "../utils/useTitleSearch";

export default function SearchModal(props) {
  return isAndroidTv() ? <TvSearch {...props} /> : <SearchPanel {...props} />;
}

function SearchPanel({ apiKey, suggestions, onSelect, onClose, offline }) {
  const [query, setQuery] = useState("");
  const { query: shownFor, results, loading } = useTitleSearch(query, apiKey);
  const { history, add, remove, clear } = useSearchHistory();
  const inputRef = useRef(null);

  useEffect(() => inputRef.current?.focus(), []);

  const open = (item) => {
    add(query);
    onSelect(item);
    onClose();
  };
  const typing = query.trim().length > 0;
  const items = typing ? results : suggestions;

  return (
    <div
      className="modal-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="search-box">
        <div className="search-input-wrap">
          <SearchIcon />
          <input
            ref={inputRef}
            className="search-input"
            placeholder="Search movies and series"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && results.length > 0 && !loading)
                open(results[0]);
            }}
          />
          <button
            className="btn btn-ghost btn-icon"
            data-gamepad-close="1"
            aria-label={query ? "Clear search" : "Close"}
            onClick={() => {
              if (!query) return onClose();
              setQuery("");
              inputRef.current?.focus();
            }}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="search-results">
          {!typing && history.length > 0 && (
            <div className="search-recent">
              {history.map((term) => (
                <span key={term} className="search-recent-item">
                  <button onClick={() => setQuery(term)}>{term}</button>
                  <button
                    aria-label={`Forget ${term}`}
                    onClick={() => remove(term)}
                  >
                    <CloseIcon size={12} />
                  </button>
                </span>
              ))}
              <button className="search-history-clear" onClick={clear}>
                Clear all
              </button>
            </div>
          )}
          {offline ? (
            <div className="search-empty">
              You're offline. Search works again once you reconnect.
            </div>
          ) : typing && !loading && results.length === 0 ? (
            <div className="search-empty">Nothing found for "{shownFor}"</div>
          ) : (
            <>
              <h3 className="search-heading">
                {typing ? "Results" : "Trending now"}
              </h3>
              <div
                className={`cards-grid search-grid${loading ? " tv-search-stale" : ""}`}
              >
                {items.map((item) => (
                  <MediaCard
                    key={`${item.media_type}_${item.id}`}
                    item={item}
                    onClick={() => open(item)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
