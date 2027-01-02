import { useEffect, useState } from "react";
import { tmdbFetch } from "./api";

/** Title artwork of a slide; `undefined` while loading, `null` if none. */
export function useTitleLogo(slide, apiKey) {
  const [logos, setLogos] = useState({});
  const key = slide ? `${slide.media_type}_${slide.id}` : null;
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
