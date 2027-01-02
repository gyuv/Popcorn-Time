import { useEffect, useRef } from "react";

const HOLD_MS = 420;
const SLOP = 9; // a finger that moves further is scrolling

/**
 * Touch handlers that call `onHold` after a press and hold, and swallow the tap
 * that follows it. iOS has no contextmenu event, so this times the touch.
 */
export function useLongPress(onHold) {
  const ref = useRef({ timer: null, x: 0, y: 0, held: false });
  useEffect(() => () => clearTimeout(ref.current.timer), []);

  const stop = () => clearTimeout(ref.current.timer);
  return {
    onTouchStart: (e) => {
      const s = ref.current;
      stop();
      s.held = false;
      if (e.touches.length > 1 || e.target.closest("button")) return;
      s.x = e.touches[0].clientX;
      s.y = e.touches[0].clientY;
      s.timer = setTimeout(() => {
        s.held = true;
        try {
          navigator.vibrate?.(12);
        } catch {}
        onHold();
      }, HOLD_MS);
    },
    onTouchMove: (e) => {
      const s = ref.current;
      const t = e.touches[0];
      if (Math.abs(t.clientX - s.x) > SLOP || Math.abs(t.clientY - s.y) > SLOP)
        stop();
    },
    onTouchEnd: (e) => {
      stop();
      if (ref.current.held && e.cancelable) e.preventDefault();
    },
    onTouchCancel: stop,
    onClickCapture: (e) => {
      if (!ref.current.held) return;
      ref.current.held = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
