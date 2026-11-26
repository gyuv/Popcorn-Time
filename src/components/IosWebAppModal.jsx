import { useState, useEffect } from "react";
import { CloseIcon, PhoneInstallIcon } from "./Icons";
import { isIosStandalone } from "../utils/platform";

function SafariShareGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ verticalAlign: "-3px", margin: "0 3px", color: "#3b82f6" }}
    >
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  );
}

function PlusSquareGlyph() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ verticalAlign: "-3px", margin: "0 3px", color: "var(--text)" }}
    >
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <line x1="12" y1="8" x2="12" y2="16" />
      <line x1="8" y1="12" x2="16" y2="12" />
    </svg>
  );
}

export default function IosWebAppModal({ onClose }) {
  const [copied, setCopied] = useState(false);
  const standalone = isIosStandalone();
  const pageUrl =
    typeof window !== "undefined" ? window.location.href : "";

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copyLink = async () => {
    if (!pageUrl) return;
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box ios-guide-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ios-guide-header">
          <div className="ios-guide-title-wrap">
            <div className="ios-guide-icon">
              <PhoneInstallIcon size={20} />
            </div>
            <div>
              <div className="ios-guide-title">Install on iPhone &amp; iPad</div>
              <div className="ios-guide-sub">
                Add Popcorn-Time to your Home Screen as a full-screen iOS web app
              </div>
            </div>
          </div>
          <button
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close"
            style={{ padding: "6px 8px" }}
          >
            <CloseIcon />
          </button>
        </div>

        {standalone ? (
          <div className="ios-guide-status ios-guide-status--ok">
            ✓ You are already running Popcorn-Time as an installed Home Screen web app!
          </div>
        ) : (
          <div className="ios-guide-steps">
            <div className="ios-guide-step">
              <div className="ios-guide-num">1</div>
              <div>
                <div className="ios-guide-step-title">Open in Safari</div>
                <div className="ios-guide-step-desc">
                  Visit this website in <strong>Safari</strong> on your iPhone or iPad.
                  (If you opened it in another browser or an in-app browser, copy the link below and paste it into Safari.)
                </div>
              </div>
            </div>

            <div className="ios-guide-step">
              <div className="ios-guide-num">2</div>
              <div>
                <div className="ios-guide-step-title">Tap the Share Button</div>
                <div className="ios-guide-step-desc">
                  Tap the <strong>Share</strong> icon <SafariShareGlyph /> in Safari&apos;s bottom bar (or top-right on iPad).
                </div>
              </div>
            </div>

            <div className="ios-guide-step">
              <div className="ios-guide-num">3</div>
              <div>
                <div className="ios-guide-step-title">Tap &ldquo;Add to Home Screen&rdquo;</div>
                <div className="ios-guide-step-desc">
                  Scroll down the Share sheet and choose{" "}
                  <strong>Add to Home Screen</strong> <PlusSquareGlyph />.
                </div>
              </div>
            </div>

            <div className="ios-guide-step">
              <div className="ios-guide-num">4</div>
              <div>
                <div className="ios-guide-step-title">Tap &ldquo;Add&rdquo; &amp; Launch</div>
                <div className="ios-guide-step-desc">
                  Tap <strong>Add</strong> in the top-right corner. Popcorn-Time will appear on your Home Screen with its own icon and launch full-screen without Safari toolbars.
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="ios-guide-footer">
          {pageUrl && (
            <button className="btn btn-secondary" onClick={copyLink}>
              {copied ? "✓ Website Link Copied" : "Copy Website Link for Safari"}
            </button>
          )}
          <button className="btn btn-primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
