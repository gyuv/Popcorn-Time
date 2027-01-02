import { useEffect, useRef } from "react";
import { isAndroidApp, isAndroidTv } from "../utils/platform";
import { setGamepadFocus } from "../utils/gamepadSpatialNav";
import { useAppUpdate } from "../utils/useAppUpdate";

/** Bottom-right card that updates the app in one press. */
export default function UpdateToast({
  updateInfo,
  activeDownloads,
  hidden,
  onWhatsNew,
  onLater,
}) {
  const update = useAppUpdate(updateInfo);
  const { phase, progress, error, canInstall, busy } = update;
  const mainRef = useRef(null);
  const waiting = activeDownloads > 0;

  // A remote can't point at the card, so it takes the focus when it appears,
  // and again whenever its main button changes.
  useEffect(() => {
    if (!isAndroidTv() || !mainRef.current) return;
    if (document.querySelector(".modal-overlay, .tv-search-overlay")) return;
    setGamepadFocus(mainRef.current, { scroll: false });
  }, [phase, canInstall, hidden]);

  // `hidden` keeps a running download going while a title is open.
  if (!canInstall || hidden) return null;

  const text = {
    idle: waiting
      ? "Finish or cancel your downloads first."
      : "Installs right here. Your list and history stay.",
    downloading: `Downloading, ${progress}%`,
    installing: "Installing. The app will restart.",
    opened: isAndroidApp()
      ? "Press Update on the next screen to finish."
      : "Drag the app into Applications to finish.",
    permission:
      "Allow Popcorn-Time to install updates, then come back. It continues by itself.",
    error,
  }[phase];

  return (
    <div
      className="update-toast"
      role="status"
      aria-live="polite"
      data-nav-zone="flow"
    >
      <strong>
        {phase === "error" ? "Update failed" : `Version ${updateInfo.latest} is ready`}
      </strong>
      <p>{text}</p>
      {phase === "downloading" && (
        <div className="update-toast-bar">
          <i style={{ transform: `scaleX(${progress / 100})` }} />
        </div>
      )}
      {phase !== "installing" && (
        <div className="update-toast-actions">
          {phase === "downloading" ? (
            <button ref={mainRef} className="btn btn-secondary" onClick={update.cancel}>
              Cancel
            </button>
          ) : (
            <button
              ref={mainRef}
              className="btn btn-primary"
              disabled={waiting}
              onClick={update.install}
            >
              {phase === "idle" ? "Update now" : "Try again"}
            </button>
          )}
          {!busy && (
            <>
              <button
                className="btn btn-ghost"
                data-gamepad-close="1"
                onClick={onLater}
              >
                Later
              </button>
              <button className="btn btn-ghost" onClick={onWhatsNew}>
                What's new
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
