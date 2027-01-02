import { useEffect, useRef, useState } from "react";
import { BTN, useGamepadLoop } from "./gamepad";
import {
  moveGamepadFocus,
  confirmGamepadFocus,
  dismissActiveOverlay,
  ensureInitialFocus,
  clearGamepadFocus,
  getGamepadFocus,
} from "./gamepadSpatialNav";
import { isPlayerGamepadActive } from "./gamepadPlayerState";

/**
 * App-wide Gamepad + Android TV D-Pad remote navigation.
 *
 *  D-pad / Arrow keys  → move spatial focus between cards, buttons, links
 *  A / Enter / Select  → activate focused element (opens IME for inputs)
 *  B / Back / Escape   → exit fullscreen → close modal → navigate back
 *  Start / Search key  → open search
 */
export function useGamepadNav({ enabled, onBack, onOpenSearch }) {
  const [connected, setConnected] = useState(false);

  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const onOpenSearchRef = useRef(onOpenSearch);
  onOpenSearchRef.current = onOpenSearch;

  const isAndroid = typeof window !== "undefined" && !!window.AndroidBridge;

  useGamepadLoop(
    {
      onConnectionChange: setConnected,
      onDirection: (dir) => {
        ensureInitialFocus();
        moveGamepadFocus(dir);
      },
      onButtonDown: (i) => {
        if (i === BTN.A) {
          ensureInitialFocus();
          confirmGamepadFocus();
        } else if (i === BTN.B) {
          if (!dismissActiveOverlay()) onBackRef.current?.();
        } else if (i === BTN.START) {
          onOpenSearchRef.current?.();
        }
      },
    },
    () => !isPlayerGamepadActive(),
    enabled,
  );

  useEffect(() => {
    if (!enabled) return;

    const handleTvBack = () => {
      if (document.documentElement.hasAttribute("data-player-fullscreen")) {
        window.dispatchEvent(new CustomEvent("streambert:tv-exit-fullscreen"));
        return true;
      }
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA")
      ) {
        active.blur();
        return true;
      }
      if (dismissActiveOverlay()) return true;
      const handled = onBackRef.current?.();
      return !!handled;
    };

    window.__handleTvBack = handleTvBack;
    const remote = (key) =>
      window.dispatchEvent(
        new CustomEvent("popcorntime:remote", { detail: key }),
      );
    window.__tvOnEnter = () => {
      remote("enter");
      ensureInitialFocus();
      return confirmGamepadFocus();
    };
    window.__tvOnDirection = (dir) => {
      const asleep = !!document.querySelector(".tv-ambient-overlay");
      remote(dir);
      if (asleep) return true; // the first press only wakes the screen
      const active = document.activeElement;
      const isText =
        active &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA");
      if (isText) {
        if (
          (dir === "left" || dir === "right") &&
          active.value &&
          active.value.length > 0
        ) {
          return false;
        }
        active.blur();
      }
      ensureInitialFocus();
      return moveGamepadFocus(dir);
    };

    const syncTextFocus = () => {
      const ae = document.activeElement;
      const isText =
        !!ae &&
        (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA") &&
        !ae.readOnly &&
        !ae.disabled;
      try {
        window.AndroidBridge?.setTextInputFocused?.(isText);
      } catch {}
    };
    document.addEventListener("focusin", syncTextFocus, true);
    document.addEventListener("focusout", syncTextFocus, true);
    syncTextFocus();

    let lastKeyRepeatAt = 0;
    const onKeyDown = (e) => {
      const isFullscreenPlayer =
        document.documentElement.hasAttribute("data-player-fullscreen");
      if (isFullscreenPlayer && isAndroid) {
        if (e.key === "Escape" || e.key === "Backspace" || e.key === "GoBack") {
          e.preventDefault();
          handleTvBack();
        }
        return;
      }
      if (!isAndroid && isPlayerGamepadActive()) return;

      const active = document.activeElement;
      const isTextInput =
        active &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA");

      if (
        e.repeat &&
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight")
      ) {
        const now = performance.now();
        if (now - lastKeyRepeatAt < 130) {
          e.preventDefault();
          return;
        }
        lastKeyRepeatAt = now;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (isTextInput) {
          active.blur();
        }
        e.preventDefault();
        ensureInitialFocus();
        moveGamepadFocus(e.key === "ArrowUp" ? "up" : "down");
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (isTextInput) {
          if (active.value && active.value.length > 0) return;
          active.blur();
        }
        e.preventDefault();
        ensureInitialFocus();
        moveGamepadFocus(e.key === "ArrowLeft" ? "left" : "right");
        return;
      }

      if (e.key === "Enter" || e.key === "NumpadEnter") {
        if (isTextInput) return;
        const focused = getGamepadFocus();
        if (focused) {
          e.preventDefault();
          confirmGamepadFocus();
        } else if (isAndroid) {
          e.preventDefault();
          ensureInitialFocus();
        }
        return;
      }

      if (
        e.key === "Escape" ||
        e.key === "GoBack" ||
        e.key === "BrowserBack" ||
        (e.key === "Backspace" && !isTextInput)
      ) {
        if (isAndroid) {
          e.preventDefault();
          handleTvBack();
        }
        return;
      }

      if (e.key === "Search" || e.key === "MediaSearch") {
        e.preventDefault();
        onOpenSearchRef.current?.();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", syncTextFocus, true);
      document.removeEventListener("focusout", syncTextFocus, true);
      try {
        window.AndroidBridge?.setTextInputFocused?.(false);
      } catch {}
      window.__handleTvBack = () => false;
      window.__tvOnEnter = () => false;
      window.__tvOnDirection = () => false;
    };
  }, [enabled, isAndroid]);

  useEffect(() => {
    if (!enabled || !isAndroid) return;
    const t = setTimeout(() => {
      if (!getGamepadFocus()) ensureInitialFocus();
    }, 350);
    return () => clearTimeout(t);
  }, [enabled, isAndroid]);

  useEffect(() => {
    if (!enabled) {
      clearGamepadFocus();
      setConnected(false);
    }
  }, [enabled]);

  return { connected };
}
