import { useEffect, useRef, useState } from "react";
import { imgUrl } from "../utils/api";
import { getGamepadFocus, setGamepadFocus } from "../utils/gamepadSpatialNav";

const IDLE_MS = 2 * 60 * 1000;
const SLIDE_MS = 14000;
const time = () =>
  new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** A calm slideshow with a clock while nobody uses the remote. */
export default function TvAmbient({ items, active, onSelect }) {
  const [on, setOn] = useState(false);
  const [i, setI] = useState(0);
  const backTo = useRef(null);
  const openRef = useRef(null);

  // Any key restarts the countdown; while the slideshow runs, it ends it.
  useEffect(() => {
    if (!active || !items.length) {
      setOn(false);
      return;
    }
    let timer;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.querySelector(".modal-overlay, .tv-search-overlay, .pop-menu"))
          return arm();
        backTo.current = getGamepadFocus();
        setOn(true);
      }, window.__ambientIdleMs || IDLE_MS);
    };
    const onKey = (e) => {
      if (e.detail !== "enter") setOn(false);
      arm();
    };
    arm();
    window.addEventListener("popcorntime:remote", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("popcorntime:remote", onKey);
    };
  }, [active, items.length]);

  useEffect(() => {
    if (!on) return;
    setGamepadFocus(openRef.current, { scroll: false });
    const t = setInterval(() => setI((n) => n + 1), SLIDE_MS);
    return () => {
      clearInterval(t);
      if (backTo.current?.isConnected)
        setGamepadFocus(backTo.current, { scroll: false });
    };
  }, [on]);

  if (!on) return null;
  const item = items[i % items.length];
  return (
    <div className="tv-ambient-overlay">
      <div
        key={item.id}
        className="tv-ambient-art"
        style={{ backgroundImage: `url(${imgUrl(item.backdrop_path, "w1280")})` }}
      />
      <div className="tv-ambient-clock">{time()}</div>
      <button
        ref={openRef}
        className="tv-ambient-open"
        onClick={() => {
          setOn(false);
          onSelect(item);
        }}
      >
        <strong>{item.title || item.name}</strong>
        <span>Press OK to open, or any other key to go back</span>
      </button>
      <button
        data-gamepad-ignore
        data-gamepad-close="1"
        aria-label="Close"
        className="tv-ambient-close"
        onClick={() => setOn(false)}
      />
    </div>
  );
}
