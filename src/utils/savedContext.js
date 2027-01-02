import { createContext } from "react";

/**
 * Watchlist access for any poster card without threading props through every
 * page. `null` (the default) simply hides the bookmark button.
 * @type {React.Context<{ isSaved: (item) => boolean, toggle: (item) => void } | null>}
 */
export const SavedContext = createContext(null);
