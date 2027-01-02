import { useRef, useState, useEffect, useCallback } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "../Icons";

/** Horizontally scrolling row of cards with paging arrows on pointer devices. */
export default function Shelf({
  id,
  title,
  children,
  ranked = false,
  wide = false,
  variant = null, // "spotlight" | "mosaic" | "filmstrip"
}) {
  const trackRef = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = useCallback(() => {
    const t = trackRef.current;
    if (!t) return;
    const start = t.scrollLeft <= 4;
    const end = t.scrollLeft + t.clientWidth >= t.scrollWidth - 4;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  }, []);

  useEffect(() => {
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, [update, children]);

  const page = (dir) => {
    const t = trackRef.current;
    t?.scrollBy?.({ left: dir * t.clientWidth * 0.82, behavior: "smooth" });
  };

  return (
    <section className="shelf" data-shelf-id={id}>
      <div className="shelf-head">
        <h3 className="shelf-title">{title}</h3>
        {!(edges.start && edges.end) && (
          <div className="shelf-arrows">
            <button
              onClick={() => page(-1)}
              disabled={edges.start}
              aria-label={`Scroll ${title} back`}
            >
              <ChevronLeftIcon size={18} />
            </button>
            <button
              onClick={() => page(1)}
              disabled={edges.end}
              aria-label={`Scroll ${title} forward`}
            >
              <ChevronRightIcon size={18} />
            </button>
          </div>
        )}
      </div>
      <div
        ref={trackRef}
        onScroll={update}
        className={`shelf-track${ranked ? " shelf-track--ranked" : ""}${wide ? " shelf-track--wide" : ""}${variant ? ` shelf-track--${variant}` : ""}`}
      >
        {children}
      </div>
    </section>
  );
}
