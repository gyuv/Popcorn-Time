/**
 * Runtime platform detection helpers for Popcorn-Time across:
 * - Web Browser (desktop & mobile web)
 * - Electron Desktop (Windows / macOS / Linux)
 * - Android TV APK (AndroidBridge with deviceType === "tv")
 * - Android Mobile APK (AndroidBridge with deviceType === "mobile")
 */

export function getAndroidDeviceType() {
  if (typeof window === "undefined" || !window.AndroidBridge) return null;
  try {
    const t = window.AndroidBridge.getDeviceType?.();
    if (t === "mobile") return "mobile";
  } catch {}
  return "tv";
}

export function isAndroidApp() {
  return getAndroidDeviceType() !== null;
}

export function isAndroidTv() {
  return getAndroidDeviceType() === "tv";
}

export function isAndroidMobile() {
  return getAndroidDeviceType() === "mobile";
}

/** Native pixels per CSS pixel, for handing page positions to the Android shell. */
export function nativePixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  if (!isAndroidTv()) return dpr;
  // TV pages are laid out at a fixed width and scaled to the screen.
  const width = Number(window.AndroidBridge.getViewWidth?.()) || 0;
  if (width > 0) return width / window.innerWidth;
  return dpr * (window.visualViewport?.scale || 1);
}

export function isElectronDesktop() {
  return (
    typeof window !== "undefined" &&
    !!window.electron &&
    !window.AndroidBridge
  );
}

export function isWebApp() {
  return (
    typeof window !== "undefined" &&
    !window.electron &&
    !window.AndroidBridge
  );
}

export function isIosDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isIosStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.navigator?.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)")?.matches === true
  );
}

export function openExternalUrl(url) {
  if (!url) return;
  if (typeof window !== "undefined" && window.electron?.openExternal) {
    window.electron.openExternal(url);
    return;
  }
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
