import { useEffect, useState } from "react";
import { STORAGE_KEYS, storage } from "../utils/storage";

const AUDIO_LABELS = {
  tamil: "Tamil",
  english: "English",
};

function normalizeAudioPref(val) {
  const s = String(val || "").toLowerCase();
  if (s === "english" || s === "en" || s === "eng") return "english";
  return "tamil";
}

export function getPreferredAudioLang() {
  return normalizeAudioPref(storage.get(STORAGE_KEYS.PREFERRED_AUDIO_LANG));
}

export function setPreferredAudioLang(next) {
  const normalized = normalizeAudioPref(next);
  storage.set(STORAGE_KEYS.PREFERRED_AUDIO_LANG, normalized);
  try {
    window.electron?.setPreferredAudioLang?.(normalized);
  } catch {}
  try {
    window.dispatchEvent(
      new CustomEvent("pt-audio-pref-changed", { detail: normalized }),
    );
  } catch {}
  return normalized;
}

/**
 * Compact D-pad-accessible button for toggling preferred player audio language
 * between Tamil and English on Movie and Series detail pages.
 */
export default function AudioPrefButton() {
  const [pref, setPref] = useState(getPreferredAudioLang);

  useEffect(() => {
    const onChanged = (e) => setPref(normalizeAudioPref(e.detail));
    window.addEventListener("pt-audio-pref-changed", onChanged);
    return () => window.removeEventListener("pt-audio-pref-changed", onChanged);
  }, []);

  const handleToggle = () => {
    const next = pref === "tamil" ? "english" : "tamil";
    setPref(setPreferredAudioLang(next));
  };

  return (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={handleToggle}
      title="Preferred default audio language (Tamil or English)"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
      Audio: {AUDIO_LABELS[pref] || "Tamil"}
    </button>
  );
}
