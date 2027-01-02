import { useCallback, useState } from "react";
import { storage } from "./storage";

const KEY = "searchHistory";
const MAX = 12;

export function useSearchHistory() {
  const [history, setHistory] = useState(() => storage.get(KEY) || []);

  const update = useCallback((change) => {
    const next = change(storage.get(KEY) || []).slice(0, MAX);
    storage.set(KEY, next);
    setHistory(next);
  }, []);

  const add = useCallback(
    (term) => {
      const t = term.trim();
      if (t) update((list) => [t, ...list.filter((h) => h !== t)]);
    },
    [update],
  );
  const remove = useCallback(
    (term) => update((list) => list.filter((h) => h !== term)),
    [update],
  );
  const clear = useCallback(() => update(() => []), [update]);

  return { history, add, remove, clear };
}
