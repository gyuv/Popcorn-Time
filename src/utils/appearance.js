import { isElectronDesktop } from "./platform";

// ── Accent colour presets & helpers ──────────────────────────────────────────
// Kept in a separate file so both App.jsx and SettingsPage.jsx can import
// without creating a circular dependency.

export const ACCENT_PRESETS = [
  {
    id: "afterlight",
    label: "Afterlight Gold",
    color: "#ffbf47",
    color2: "#ffc256",
    onColor: "#191308",
    dim: "rgba(255,191,71,0.16)",
    glow: "0 0 30px rgba(255,191,71,0.28)",
  },
  {
    id: "lime",
    label: "Electric Lime",
    color: "#c9f95b",
    color2: "#d8ff7a",
    onColor: "#14180a",
    dim: "rgba(201,249,91,0.15)",
    glow: "0 0 30px rgba(201,249,91,0.22)",
  },
  {
    id: "red",
    label: "Red",
    color: "#e50914",
    color2: "#ff1a24",
    onColor: "#ffffff",
    dim: "rgba(229,9,20,0.15)",
    glow: "0 0 30px rgba(229,9,20,0.3)",
  },
  {
    id: "blue",
    label: "Blue",
    color: "#2563eb",
    color2: "#3b82f6",
    dim: "rgba(37,99,235,0.15)",
    glow: "0 0 30px rgba(37,99,235,0.3)",
  },
  {
    id: "purple",
    label: "Purple",
    color: "#7c3aed",
    color2: "#8b5cf6",
    dim: "rgba(124,58,237,0.15)",
    glow: "0 0 30px rgba(124,58,237,0.3)",
  },
  {
    id: "green",
    label: "Green",
    color: "#059669",
    color2: "#10b981",
    dim: "rgba(5,150,105,0.15)",
    glow: "0 0 30px rgba(5,150,105,0.3)",
  },
  {
    id: "orange",
    label: "Orange",
    color: "#d97706",
    color2: "#f59e0b",
    dim: "rgba(217,119,6,0.15)",
    glow: "0 0 30px rgba(217,119,6,0.3)",
  },
  {
    id: "pink",
    label: "Pink",
    color: "#db2777",
    color2: "#ec4899",
    dim: "rgba(219,39,119,0.15)",
    glow: "0 0 30px rgba(219,39,119,0.3)",
  },
];

export function applyAccentColor(presetId) {
  const preset =
    ACCENT_PRESETS.find((p) => p.id === presetId) ?? ACCENT_PRESETS[0];
  const root = document.documentElement;
  root.style.setProperty("--red", preset.color);
  root.style.setProperty("--red2", preset.color2);
  root.style.setProperty("--accent", preset.color);
  root.style.setProperty("--on-accent", preset.onColor || "#ffffff");
  root.style.setProperty("--red-dim", preset.dim);
  root.style.setProperty("--red-glow", preset.glow);
}

// ── Theme presets ─────────────────────────────────────────────────────────────

/**
 * Each theme defines the background/surface/text CSS variables.
 * The accent colour (--red / --red2 / ...) is applied via applyAccentColor.
 */
export const THEME_PRESETS = [
  {
    id: "afterlight",
    label: "Afterlight",
    description: "Obsidian & warm studio surfaces",
    vars: {
      "--bg": "#0b0c0f",
      "--surface": "#15161a",
      "--surface2": "#1d1f24",
      "--surface3": "#282a31",
      "--border": "rgba(255,255,255,0.085)",
      "--text": "#faf9f7",
      "--text2": "#a8a7ae",
      "--text3": "#85858e",
    },
  },
  {
    id: "dark",
    label: "Dark",
    description: "Default dark theme",
    vars: {
      "--bg": "#0a0a0a",
      "--surface": "#111111",
      "--surface2": "#1a1a1a",
      "--surface3": "#222222",
      "--border": "#2a2a2a",
      "--text": "#f0f0f0",
      "--text2": "#c0c0c0",
      "--text3": "#909090",
    },
  },
  {
    id: "amoled",
    label: "AMOLED",
    description: "Very black :) (for OLED displays)",
    vars: {
      "--bg": "#000000",
      "--surface": "#080808",
      "--surface2": "#111111",
      "--surface3": "#181818",
      "--border": "#1f1f1f",
      "--text": "#ffffff",
      "--text2": "#cccccc",
      "--text3": "#888888",
    },
  },
  {
    id: "mocha",
    label: "Mocha",
    description: "Warm dark brown tones",
    vars: {
      "--bg": "#0e0b09",
      "--surface": "#1a1410",
      "--surface2": "#231c16",
      "--surface3": "#2e251d",
      "--border": "#3a2e24",
      "--text": "#f0e8df",
      "--text2": "#c4b09a",
      "--text3": "#8a7060",
    },
  },
  {
    id: "slate",
    label: "Slate",
    description: "Cool blue-grey tones",
    vars: {
      "--bg": "#0d1117",
      "--surface": "#161b22",
      "--surface2": "#1f2937",
      "--surface3": "#273344",
      "--border": "#30363d",
      "--text": "#e6edf3",
      "--text2": "#8b949e",
      "--text3": "#6e7681",
    },
  },
  {
    id: "sapphire",
    label: "Sapphire",
    description: "Deep midnight blue",
    vars: {
      "--bg": "#050914",
      "--surface": "#0d1426",
      "--surface2": "#141f38",
      "--surface3": "#1c2a4a",
      "--border": "rgba(255,255,255,0.1)",
      "--text": "#f7f8fa",
      "--text2": "#b4b9c6",
      "--text3": "#858c9c",
    },
  },
  {
    id: "emerald",
    label: "Emerald",
    description: "Dark forest green",
    vars: {
      "--bg": "#050d0b",
      "--surface": "#0c1a16",
      "--surface2": "#132922",
      "--surface3": "#1b382f",
      "--border": "rgba(255,255,255,0.1)",
      "--text": "#f7f8fa",
      "--text2": "#b4b9c6",
      "--text3": "#858c9c",
    },
  },
  {
    id: "violet",
    label: "Violet",
    description: "Dark nebula purple",
    vars: {
      "--bg": "#080612",
      "--surface": "#131024",
      "--surface2": "#1d1836",
      "--surface3": "#292249",
      "--border": "rgba(255,255,255,0.1)",
      "--text": "#f7f8fa",
      "--text2": "#b4b9c6",
      "--text3": "#858c9c",
    },
  },
  {
    id: "light",
    label: "Light",
    description: "Very white (basic light theme)",
    vars: {
      "--bg": "#ebebed",
      "--surface": "#f8f8fa",
      "--surface2": "#eeeef0",
      "--surface3": "#e2e2e5",
      "--border": "#c8c8cc",
      "--text": "#111113",
      "--text2": "#3a3a40",
      "--text3": "#6b6b74",
    },
  },
  {
    id: "custom",
    label: "Custom",
    description: "Your own colours",
    vars: null,
  },
];

/** Default custom theme vars (used when user first opens the custom editor). */
export const DEFAULT_CUSTOM_VARS = {
  "--bg": "#0a0a0a",
  "--surface": "#111111",
  "--surface2": "#1a1a1a",
  "--surface3": "#222222",
  "--border": "#2a2a2a",
  "--text": "#f0f0f0",
  "--text2": "#c0c0c0",
  "--text3": "#909090",
};

/**
 * Apply a theme by id.
 * @param {string} themeId  - id from THEME_PRESETS
 * @param {object|null} customVars - only used when themeId === "custom"
 */
export function applyTheme(themeId, customVars = null) {
  const preset =
    THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0];
  const vars =
    themeId === "custom" ? (customVars ?? DEFAULT_CUSTOM_VARS) : preset.vars;
  const root = document.documentElement;
  for (const [prop, value] of Object.entries(vars)) {
    root.style.setProperty(prop, value);
  }
}

export const DEFAULT_THUMBNAIL_SCALE = 100;
export const THUMBNAIL_SCALE_MIN = 60;
export const THUMBNAIL_SCALE_MAX = 180;

export function clampThumbnailScale(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return DEFAULT_THUMBNAIL_SCALE;
  return Math.max(THUMBNAIL_SCALE_MIN, Math.min(THUMBNAIL_SCALE_MAX, Math.round(n)));
}

export function applyThumbnailScale(pct) {
  const clamped = clampThumbnailScale(pct);
  document.documentElement.style.setProperty("--thumb-scale", String(clamped / 100));
  return clamped;
}

const FONT_SCALES = { sm: 0.87, normal: 1, lg: 1.15 };

/** The desktop app zooms its window; elsewhere every text size is multiplied. */
export function applyFontSize(size) {
  const scale = FONT_SCALES[size] ?? 1;
  if (isElectronDesktop() && window.electron.setZoomFactor)
    window.electron.setZoomFactor(scale);
  else
    document.documentElement.style.setProperty("--text-scale", String(scale));
}
