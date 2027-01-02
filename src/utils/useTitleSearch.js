import { useEffect, useState } from "react";
import { tmdbFetch } from "./api";

/** Debounced title search across movies and series. */
export function useTitleSearch(query, apiKey) {
  const [state, setState] = useState({ query: "", results: [], loading: false });
  const term = query.trim();

  useEffect(() => {
    if (!term) {
      setState({ query: "", results: [], loading: false });
      return;
    }
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(() => {
      tmdbFetch(
        `/search/multi?query=${encodeURIComponent(term)}&page=1`,
        apiKey,
        { signal: ctrl.signal },
      )
        .then((data) => {
          if (ctrl.signal.aborted) return;
          const titles = (data.results || []).filter(
            (r) => r.media_type !== "person",
          );
          // Titles without artwork are rarely what was meant.
          titles.sort((a, b) => !!b.poster_path - !!a.poster_path);
          setState({ query: term, results: titles, loading: false });
        })
        .catch(() => {
          if (!ctrl.signal.aborted)
            setState({ query: term, results: [], loading: false });
        });
    }, 280);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [term, apiKey]);

  return state;
}
