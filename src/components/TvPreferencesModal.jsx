import { useState } from "react";
import { CloseIcon, CheckIcon } from "./Icons";
import {
  getPreferredAudioLang,
  setPreferredAudioLang,
} from "./AudioPrefButton";
import {
  HOME_ROWS,
  ROW_STYLES,
  loadHomeLayout,
  loadHomeViewMode,
  saveHomeLayout,
  saveHomeViewMode,
} from "../utils/homeLayout";
import { announceSaved } from "../utils/useAutoSave";
import { storage, STORAGE_KEYS } from "../utils/storage";
import {
  PREFERRED_LANGUAGES,
  loadTvPrefs,
  saveTvPrefs,
} from "../utils/tvPrefs";
import {
  ACCENT_PRESETS,
  THEME_PRESETS,
  applyAccentColor,
  applyTheme,
  applyThumbnailScale,
  clampThumbnailScale,
  THUMBNAIL_SCALE_MIN,
  THUMBNAIL_SCALE_MAX,
} from "../utils/appearance";

export default function TvPreferencesModal({ onClose }) {
  const [prefs, setPrefs] = useState(loadTvPrefs);
  const [rowStyle, setRowStyle] = useState(loadHomeViewMode);
  const [layout, setLayout] = useState(loadHomeLayout);
  const [theme, setTheme] = useState(
    () => storage.get(STORAGE_KEYS.THEME) || "afterlight",
  );
  const [accent, setAccent] = useState(
    () => storage.get(STORAGE_KEYS.ACCENT_COLOR) || "afterlight",
  );
  const [autoplayEnabled, setAutoplayEnabled] = useState(
    () => storage.get(STORAGE_KEYS.AUTOPLAY_NEXT_ENABLED) ?? true,
  );
  const [autoplayDuration, setAutoplayDuration] = useState(
    () => storage.get(STORAGE_KEYS.AUTOPLAY_NEXT_DURATION) ?? 5,
  );
  const [introSkipMode, setIntroSkipMode] = useState(
    () => storage.get(STORAGE_KEYS.INTRO_SKIP_MODE) || "off",
  );
  const [thumbScale, setThumbScale] = useState(() =>
    clampThumbnailScale(storage.get(STORAGE_KEYS.THUMBNAIL_SCALE) ?? 100),
  );
  const [audioPref, setAudioPref] = useState(getPreferredAudioLang);

  const updateAudioPref = (lang) => {
    setAudioPref(setPreferredAudioLang(lang));
  };

  const updateThumbScale = (val) => {
    const next = applyThumbnailScale(val);
    setThumbScale(next);
    storage.set(STORAGE_KEYS.THUMBNAIL_SCALE, next);
  };

  const toggleAutoplayEnabled = () => {
    const next = !autoplayEnabled;
    setAutoplayEnabled(next);
    storage.set(STORAGE_KEYS.AUTOPLAY_NEXT_ENABLED, next);
  };

  const cycleAutoplayDuration = () => {
    const cycle = [5, 10, 0];
    const next = cycle[(cycle.indexOf(autoplayDuration) + 1) % cycle.length];
    setAutoplayDuration(next);
    storage.set(STORAGE_KEYS.AUTOPLAY_NEXT_DURATION, next);
  };

  const setIntroMode = (mode) => {
    setIntroSkipMode(mode);
    storage.set(STORAGE_KEYS.INTRO_SKIP_MODE, mode);
    window.dispatchEvent(
      new CustomEvent("popcorntime:tv-prefs-changed", { detail: prefs }),
    );
  };

  const updatePrefs = (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveTvPrefs(next);
  };

  const toggleRow = (id) => {
    const visible = { ...layout.visible, [id]: !layout.visible[id] };
    setLayout({ ...layout, visible });
    saveHomeLayout(layout.order, visible);
    announceSaved();
  };

  const toggleLanguage = (code) => {
    const cur = prefs.preferredLanguages || [];
    const next = cur.includes(code)
      ? cur.filter((c) => c !== code)
      : [...cur, code];
    updatePrefs({ preferredLanguages: next });
  };

  const selectedLangs = prefs.preferredLanguages || [];

  return (
    <div
      className="modal-overlay tv-prefs-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="tv-prefs-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tv-prefs-header">
          <div>
            <div className="tv-prefs-title">Quick settings</div>
            <div className="tv-prefs-sub">
              The same settings as the Settings page, one press away
            </div>
          </div>
          <button
            className="btn btn-ghost btn-icon"
            data-gamepad-close="1"
            onClick={onClose}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="tv-prefs-body">
          <div className="tv-prefs-section">
            <div className="tv-prefs-label">Theme</div>
            <div className="tv-prefs-grid">
              {THEME_PRESETS.filter((t) => t.vars).map((t) => (
                <button
                  key={t.id}
                  className={`tv-pref-chip${theme === t.id ? " tv-pref-chip--active" : ""}`}
                  onClick={() => {
                    setTheme(t.id);
                    storage.set(STORAGE_KEYS.THEME, t.id);
                    applyTheme(t.id);
                    announceSaved();
                  }}
                >
                  <span
                    className="tv-pref-swatch"
                    style={{ background: t.vars["--surface2"] }}
                  />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="tv-prefs-section">
            <div className="tv-prefs-label">Accent colour</div>
            <div className="tv-prefs-grid">
              {ACCENT_PRESETS.map((a) => (
                <button
                  key={a.id}
                  className={`tv-pref-chip${accent === a.id ? " tv-pref-chip--active" : ""}`}
                  onClick={() => {
                    setAccent(a.id);
                    storage.set(STORAGE_KEYS.ACCENT_COLOR, a.id);
                    applyAccentColor(a.id);
                    window.dispatchEvent(
                      new CustomEvent("streambert:player-settings-changed"),
                    );
                    announceSaved();
                  }}
                >
                  <span
                    className="tv-pref-swatch"
                    style={{ background: a.color }}
                  />
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Card Layout */}
          <div className="tv-prefs-section">
            <div className="tv-prefs-label">Card Layout</div>
            <div className="tv-prefs-two-col">
              <button
                className={`tv-pref-chip${prefs.cardStyle === "poster" ? " tv-pref-chip--active" : ""}`}
                onClick={() => updatePrefs({ cardStyle: "poster" })}
              >
                {prefs.cardStyle === "poster" && <CheckIcon size={13} />}
                <span>Poster Cards (2:3)</span>
              </button>
              <button
                className={`tv-pref-chip${prefs.cardStyle === "landscape" ? " tv-pref-chip--active" : ""}`}
                onClick={() => updatePrefs({ cardStyle: "landscape" })}
              >
                {prefs.cardStyle === "landscape" && <CheckIcon size={13} />}
                <span>Cinema Backdrop (16:9)</span>
              </button>
            </div>
          </div>

          <div className="tv-prefs-section">
            <div className="tv-prefs-label">Row style</div>
            <div className="tv-prefs-row">
              {ROW_STYLES.map((r) => (
                <button
                  key={r.id}
                  className={`tv-pref-chip${rowStyle === r.id ? " tv-pref-chip--active" : ""}`}
                  onClick={() => {
                    setRowStyle(r.id);
                    saveHomeViewMode(r.id);
                    announceSaved();
                  }}
                >
                  {rowStyle === r.id && <CheckIcon size={13} />}
                  <span>{r.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Thumbnail Size (All Pages) */}
          <div className="tv-prefs-section">
            <div className="tv-prefs-label">
              Thumbnail Size (Home &amp; All Pages) — {thumbScale}%
            </div>
            <div className="tv-prefs-row">
              {[75, 85, 100, 125, 150].map((pct) => (
                <button
                  key={pct}
                  className={`tv-pref-chip${thumbScale === pct ? " tv-pref-chip--active" : ""}`}
                  onClick={() => updateThumbScale(pct)}
                >
                  {thumbScale === pct && <CheckIcon size={13} />}
                  <span>{pct === 100 ? "100% (Default)" : `${pct}%`}</span>
                </button>
              ))}
              <button
                className="tv-pref-chip"
                disabled={thumbScale <= THUMBNAIL_SCALE_MIN}
                onClick={() => updateThumbScale(thumbScale - 10)}
              >
                −10%
              </button>
              <button
                className="tv-pref-chip"
                disabled={thumbScale >= THUMBNAIL_SCALE_MAX}
                onClick={() => updateThumbScale(thumbScale + 10)}
              >
                +10%
              </button>
            </div>
          </div>

          {/* Playback & Spotlight */}
          <div className="tv-prefs-section">
            <div className="tv-prefs-label">Playback & Spotlight</div>
            <div className="tv-prefs-two-col">
              <button
                className={`tv-pref-chip${prefs.autoFullscreen ? " tv-pref-chip--active" : ""}`}
                onClick={() =>
                  updatePrefs({ autoFullscreen: !prefs.autoFullscreen })
                }
              >
                Auto Fullscreen on Play: {prefs.autoFullscreen ? "ON" : "OFF"}
              </button>
              <button
                className={`tv-pref-chip${prefs.heroAutoCycle ? " tv-pref-chip--active" : ""}`}
                onClick={() =>
                  updatePrefs({ heroAutoCycle: !prefs.heroAutoCycle })
                }
              >
                Spotlight Auto-Cycle: {prefs.heroAutoCycle ? "ON" : "OFF"}
              </button>
              <button
                className={`tv-pref-chip${prefs.ambient ? " tv-pref-chip--active" : ""}`}
                onClick={() => updatePrefs({ ambient: !prefs.ambient })}
              >
                Ambient Slideshow When Idle: {prefs.ambient ? "ON" : "OFF"}
              </button>
              <button
                className={`tv-pref-chip${autoplayEnabled ? " tv-pref-chip--active" : ""}`}
                onClick={toggleAutoplayEnabled}
              >
                Auto-Play Next Episode: {autoplayEnabled ? "ON" : "OFF"}
              </button>
              <button
                className={`tv-pref-chip${autoplayEnabled ? " tv-pref-chip--active" : ""}`}
                onClick={cycleAutoplayDuration}
              >
                Up Next Timer:{" "}
                {autoplayDuration === 0 ? "Manual" : `${autoplayDuration}s`}
              </button>
            </div>
            <div className="tv-prefs-row" style={{ marginTop: 4 }}>
              {[
                { id: "off", label: "Intro Skip: Off" },
                { id: "auto", label: "Intro Skip: Auto" },
                { id: "manual", label: "Intro Skip: Button" },
              ].map((m) => (
                <button
                  key={m.id}
                  className={`tv-pref-chip${introSkipMode === m.id ? " tv-pref-chip--active" : ""}`}
                  onClick={() => setIntroMode(m.id)}
                >
                  {introSkipMode === m.id && <CheckIcon size={13} />}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
            <div className="tv-prefs-row" style={{ marginTop: 6 }}>
              {[
                { id: "tamil", label: "Default Audio: Tamil" },
                { id: "english", label: "Default Audio: English" },
              ].map((a) => (
                <button
                  key={a.id}
                  className={`tv-pref-chip${audioPref === a.id ? " tv-pref-chip--active" : ""}`}
                  onClick={() => updateAudioPref(a.id)}
                >
                  {audioPref === a.id && <CheckIcon size={13} />}
                  <span>{a.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Preferred Content Languages (Multi-select) */}
          <div className="tv-prefs-section">
            <div className="tv-prefs-label">
              Preferred Content Languages (Multi-Select — Filters Home Titles &
              Posters)
            </div>
            <div className="tv-prefs-row">
              <button
                className={`tv-pref-chip${selectedLangs.length === 0 ? " tv-pref-chip--active" : ""}`}
                onClick={() => updatePrefs({ preferredLanguages: [] })}
              >
                {selectedLangs.length === 0 && <CheckIcon size={13} />}
                <span>All Languages</span>
              </button>
              {PREFERRED_LANGUAGES.map((lang) => {
                const active = selectedLangs.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    className={`tv-pref-chip${active ? " tv-pref-chip--active" : ""}`}
                    onClick={() => toggleLanguage(lang.code)}
                  >
                    {active && <CheckIcon size={13} />}
                    <span>{lang.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Home Shelves Visibility */}
          <div className="tv-prefs-section">
            <div className="tv-prefs-label">Home Shelves</div>
            <div className="tv-prefs-row">
              {HOME_ROWS.map((r) => (
                <button
                  key={r.id}
                  className={`tv-pref-chip${layout.visible[r.id] ? " tv-pref-chip--active" : ""}`}
                  onClick={() => toggleRow(r.id)}
                >
                  {layout.visible[r.id] && <CheckIcon size={13} />}
                  <span>{r.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="tv-prefs-footer">
          <button className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
