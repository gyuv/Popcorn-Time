import { useEffect, useRef } from "react";
import { isAndroidTv, isWebApp } from "../utils/platform";
import { setGamepadFocus } from "../utils/gamepadSpatialNav";
import { serverLabel } from "../utils/serverFinder";
import { ChevronRightIcon } from "./Icons";

/** Calm full-player screen shown while a working server is being found. */
export function ServerFinderOverlay({ finder, art, onStop }) {
  const { phase, servers, current } = finder;
  const actionRef = useRef(null);
  const rootRef = useRef(null);

  // Pressing Play on a phone would otherwise leave the player below the fold.
  useEffect(() => {
    rootRef.current
      ?.closest(".player-wrap")
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (isAndroidTv() && phase !== "analysing" && actionRef.current)
      setGamepadFocus(actionRef.current, { scroll: false });
  }, [phase]);

  const online = servers.filter((s) => s.state === "online").length;
  const none = phase === "none";
  const title = none
    ? "No server answered"
    : phase === "analysing"
      ? "Finding your best server"
      : `Connecting to ${serverLabel(current)}`;
  const detail = none
    ? "Check your connection, or try again in a moment."
    : phase === "analysing"
      ? online > 0
        ? `${online} of ${servers.length} servers are answering`
        : "Checking every server"
      : isWebApp()
        ? "Opening the player"
        : "Making sure the video really plays";

  return (
    <div
      ref={rootRef}
      className={`finder-overlay${none ? " finder-overlay--still" : ""}`}
    >
      {art && (
        <div
          className="finder-art"
          style={{ backgroundImage: `url(${art})` }}
        />
      )}
      <div className="finder-orb" aria-hidden="true">
        <i />
        <i />
        <i />
        <b />
      </div>
      <div className="finder-text" role="status" aria-live="polite">
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      <div className="finder-servers" aria-hidden="true">
        {servers.map((s) => (
          <span key={s.key} className={`finder-dot finder-dot--${s.state}`}>
            <em>{s.label}</em>
          </span>
        ))}
      </div>
      <div className="finder-actions">
        {none && (
          <button
            ref={actionRef}
            className="btn btn-primary"
            onClick={finder.retry}
          >
            Try again
          </button>
        )}
        {phase === "trying" && (
          <>
            <button
              ref={actionRef}
              className="btn btn-secondary"
              onClick={finder.next}
            >
              Next server
            </button>
            {!isWebApp() && (
              <button className="btn btn-secondary" onClick={finder.keep}>
                Show it anyway
              </button>
            )}
          </>
        )}
        <button
          className="btn btn-ghost"
          data-gamepad-close="1"
          onClick={onStop}
        >
          Stop
        </button>
      </div>
    </div>
  );
}

/** Sits under the player: which server is in use, and one tap to move on. */
export function ServerBar({ label, hint, onNext, onShowAll, disabled }) {
  const allRef = useRef(null);
  return (
    <div className="server-bar">
      <div className="server-bar-text">
        <strong>{label}</strong>
        <span>{hint}</span>
      </div>
      <button
        ref={allRef}
        className="btn btn-ghost"
        onClick={() => {
          // Keep the whole list on screen, above the bar if need be.
          const r = allRef.current.getBoundingClientRect();
          const top = Math.max(
            80,
            Math.min(r.bottom, window.innerHeight - 480),
          );
          onShowAll({
            bottom: top,
            left: Math.min(r.left, window.innerWidth - 260),
          });
        }}
      >
        All servers
      </button>
      <button className="btn btn-primary" onClick={onNext} disabled={disabled}>
        Next server <ChevronRightIcon size={18} />
      </button>
    </div>
  );
}
