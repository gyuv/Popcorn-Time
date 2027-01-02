// Generic spatial navigation over whatever's currently in the DOM. Works
// for both Gamepad controllers and Android TV D-pad remotes.
//
// Add `data-gamepad-ignore` to any container to exclude it (and everything
// inside it) from navigation. Add `data-gamepad-close` to a modal's
// close/cancel button so Back / B can find it reliably.

import { nativePixelRatio } from "./platform";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not(:disabled)",
  '[role="button"]:not([aria-disabled="true"])',
  ".card",
    ".episode-card",
  ".search-result",
  ".search-history-item",
  ".source-dropdown__item",
  ".season-btn",
  ".settings-nav-btn",
  ".cast-card",
  ".cast-person",
  ".blocked-modal-row",
  ".library-fav-card",
  ".history-row",
  ".episode-check-item",
  ".context-menu-item",
  ".chip",
  ".tv-brand",
  ".tv-nav-pill",
  ".tv-chip",
  ".tv-genre-pill",
  ".tv-pager-btn",
  ".tv-pref-chip",
  '[tabindex]:not([tabindex="-1"])',
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
].join(",");

const NAV_SELECTOR = ".app-header, .bottom-nav, .tv-topbar";
const FOCUS_CLASS = "gamepad-focused";

const RAIL_SELECTOR = ".tv-topbar"; // the TV's side menu

let currentEl = null;
let lastContentEl = null; // where the side menu returns to

function isVisible(el) {
  if (!el || !(el instanceof HTMLElement) || !el.isConnected) return false;
  if (el.closest("[data-gamepad-ignore]")) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  // Wide lookahead so vertical & horizontal TV scrolling reaches offscreen rows/cards.
  if (
    rect.bottom <= -600 ||
    rect.top >= window.innerHeight + 1600 ||
    rect.right <= -600 ||
    rect.left >= window.innerWidth + 1200
  ) {
    return false;
  }
  // Fast path: elements with a non-null offsetParent are laid out and not display:none.
  // Only pay getComputedStyle() when offsetParent is null (fixed/sticky/hidden check).
  if (el.offsetParent === null) {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (style.position !== "fixed" && style.position !== "sticky") return false;
  }
  return true;
}

function isModalRoot(el) {
  if (!(el instanceof HTMLElement)) return false;
  const style = getComputedStyle(el);
  if (style.position !== "fixed") return false;
  if (el.classList.contains("source-dropdown--fixed")) return true;
  const rect = el.getBoundingClientRect();
  return (
    rect.width >= window.innerWidth * 0.45 &&
    rect.height >= window.innerHeight * 0.45
  );
}

function getScopeRoot() {
  const dropdowns = Array.from(
    document.querySelectorAll(
      ".source-dropdown--fixed, .context-menu, .pop-menu",
    ),
  ).filter((el) => isVisible(el));
  if (dropdowns.length > 0) return dropdowns[dropdowns.length - 1];

  const overlays = Array.from(
    document.querySelectorAll(
      '[class*="overlay"], .apikey-modal, [style*="z-index: 6000"]',
    ),
  ).filter((el) => isVisible(el) && isModalRoot(el));
  if (overlays.length === 0) return document;
  return overlays[overlays.length - 1];
}

function getCandidates() {
  const root = getScopeRoot();
  const semantic = root.querySelectorAll(FOCUSABLE_SELECTOR);
  const out = [];
  for (const el of semantic) {
    if (!isVisible(el)) continue;
    out.push(el);
  }
  return out;
}

function clearHighlight() {
  currentEl?.classList.remove(FOCUS_CLASS);
}

/**
 * TV home: one row at a time sits under the stage, and the row slides so that
 * the focused card stays in the same place.
 */
let lastGlide = 0;
function glideRows(el) {
  const home = el.closest(".tv-home");
  const rows = home?.querySelector(".tv-rows");
  if (!rows) return false;
  // While a key is held, the animation would fall behind the focus.
  const now = Date.now();
  const calm =
    document.body.classList.contains("no-anim") || now - lastGlide < 200;
  lastGlide = now;
  const to = (box, pos) => {
    try {
      box.scrollTo({ ...pos, behavior: calm ? "auto" : "smooth" });
    } catch {
      if ("top" in pos) box.scrollTop = pos.top;
      if ("left" in pos) box.scrollLeft = pos.left;
    }
  };
  if (!rows.contains(el)) {
    to(rows, { top: 0 });
    return true;
  }
  const row = el.closest("[data-shelf-id], .tools");
  if (!row) return false; // result grids scroll like any page
  to(rows, {
    top:
      rows.scrollTop +
      row.getBoundingClientRect().top -
      rows.getBoundingClientRect().top,
  });
  const track = el.closest(".tv-shelf-track");
  if (track)
    to(track, {
      left:
        track.scrollLeft +
        el.getBoundingClientRect().left -
        track.getBoundingClientRect().left -
        12,
    });
  return true;
}

export function setGamepadFocus(
  el,
  { scroll = true, block = "nearest", behavior = "auto" } = {},
) {
  clearHighlight();
  currentEl = el || null;
  if (!currentEl) return;
  currentEl.classList.add(FOCUS_CLASS);
  try {
    const tag = currentEl.tagName;
    if (tag !== "INPUT" && tag !== "TEXTAREA") {
      currentEl.focus?.({ preventScroll: true });
    }
  } catch {}
  if (!currentEl.closest(RAIL_SELECTOR)) lastContentEl = currentEl;
  window.dispatchEvent(
    new CustomEvent("popcorntime:focus", { detail: currentEl }),
  );
  if (scroll) {
    if (glideRows(currentEl)) return;
    if (currentEl.closest(".tv-hero, .home-hero, .detail-hero")) {
      const mainEl = currentEl.closest(".main") || document.querySelector(".main");
      if (mainEl) {
        mainEl.scrollTo?.({ top: 0, behavior });
      }
    } else if (!currentEl.closest(NAV_SELECTOR)) {
      currentEl.scrollIntoView?.({
        block,
        inline: "nearest",
        behavior,
      });
    }
  }
}

export function getGamepadFocus() {
  return currentEl && document.contains(currentEl) ? currentEl : null;
}

export function clearGamepadFocus() {
  clearHighlight();
  currentEl = null;
}

export function confirmGamepadFocus() {
  const el = getGamepadFocus();
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    el.focus?.();
    try {
      if (window.AndroidBridge?.showKeyboardAt) {
        const rect = el.getBoundingClientRect();
        const dpr = nativePixelRatio();
        window.AndroidBridge.showKeyboardAt(
          Math.round((rect.left + rect.width / 2) * dpr),
          Math.round((rect.top + rect.height / 2) * dpr),
        );
      } else {
        el.click?.();
        window.AndroidBridge?.showKeyboard?.();
      }
    } catch {}
    return true;
  }
  el.click();
  return true;
}

export function dismissActiveOverlay() {
  const root = getScopeRoot();
  if (root === document) {
    // The update card is no modal, but Back puts it away. While it downloads it
    // has no close button, so Back can't cancel that by accident.
    const later = document.querySelector(".update-toast [data-gamepad-close]");
    later?.click();
    return !!later;
  }
  const closeBtn = root.querySelector(
    '[data-gamepad-close], [aria-label="Close" i], .modal-close, .close-btn, .trailer-close-btn',
  );
  if (closeBtn instanceof HTMLElement) {
    closeBtn.click();
    return true;
  }
  if (root instanceof HTMLElement) {
    // Menus close on a press outside them, other overlays on their backdrop.
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    if (root.isConnected) root.click();
    return true;
  }
  return false;
}

function pickInitial(candidates, scope = document) {
  if (candidates.length === 0) return null;
  let pool = candidates;
  if (scope === document) {
    const contentOnly = candidates.filter(
      (el) => !el.closest(NAV_SELECTOR),
    );
    if (contentOnly.length > 0) pool = contentOnly;
  }
  let best = null;
  let bestScore = Infinity;
  for (const el of pool) {
    const r = el.getBoundingClientRect();
    const isTopOrSide = !!el.closest(NAV_SELECTOR);
    const isCloseBtn = el.hasAttribute("data-gamepad-close");
    const isPrimaryCta = el.matches(
      ".detail-actions .btn-primary, .tv-cta-btn.btn-primary, .tv-upnext-play-btn",
    );
    const offscreenPenalty = r.bottom <= 24 || r.top >= window.innerHeight ? 20000 : 0;
    const penalty =
      (isTopOrSide ? 50000 : 0) +
      offscreenPenalty +
      (isCloseBtn ? 800 : 0) +
      (isPrimaryCta ? -2000 : 0);
    const score = Math.max(0, r.top) * 2 + Math.max(0, r.left) + penalty;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

/** Left/right changes sliders and number fields, which a remote can't drag. */
function nudgeValue(el, direction) {
  if (!(el instanceof HTMLInputElement) || !/^(range|number)$/.test(el.type))
    return false;
  try {
    if (direction === "right") el.stepUp();
    else el.stepDown();
  } catch {
    return false;
  }
  // React tracks the value it last set and ignores events that match it.
  const value = el.value;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
    el,
    value,
  );
  el._valueTracker?.setValue("");
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

/** The candidate that lies next in a direction, or null. */
function nearest(from, candidates, direction) {
  const fromRect = from.getBoundingClientRect();
  const fromCx = fromRect.left + fromRect.width / 2;
  const fromCy = fromRect.top + fromRect.height / 2;

  let best = null;
  let bestScore = Infinity;

  if (direction === "left" || direction === "right") {
    const dir = direction === "right" ? 1 : -1;
    // Only elements sharing vertical overlap, i.e. the same visual row
    for (const el of candidates) {
      if (el === from) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = (cx - fromCx) * dir;
      if (dx <= 4) continue;
      const vOverlap =
        Math.min(fromRect.bottom, r.bottom) - Math.max(fromRect.top, r.top);
      if (vOverlap <= 2) continue;
      const score = dx + Math.abs(cy - fromCy) * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    // Nothing further in this row: stay put instead of jumping diagonally.
  } else {
    const dir = direction === "down" ? 1 : -1;
    // Row-banded vertical search: prefer the nearest vertical row below/above
    const valid = [];
    for (const el of candidates) {
      if (el === from) continue;
      const r = el.getBoundingClientRect();
      const cy = r.top + r.height / 2;
      const dy = (cy - fromCy) * dir;
      if (dy <= 6) continue;
      // Exclude elements that significantly overlap vertically with current element
      const verticalGap =
        dir === 1 ? r.top - fromRect.bottom : fromRect.top - r.bottom;
      if (verticalGap < -Math.min(fromRect.height, r.height) * 0.4) continue;
      valid.push({ el, r, dy });
    }
    if (valid.length > 0) {
      // Find the closest row band (minimum dy) and allow items within 28px of that band
      const minDy = Math.min(...valid.map((v) => v.dy));
      const bandThreshold = minDy + 36;
      for (const { el, r, dy } of valid) {
        if (dy > bandThreshold) continue;
        const cx = r.left + r.width / 2;
        const hOverlap =
          Math.min(fromRect.right, r.right) - Math.max(fromRect.left, r.left);
        const horizPenalty =
          hOverlap > 0 ? 0 : Math.abs(cx - fromCx) * 1.2;
        const score = dy + horizPenalty;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }
      // If somehow missed, score all valid
      if (!best) {
        for (const { el, r, dy } of valid) {
          const cx = r.left + r.width / 2;
          const score = dy * 2 + Math.abs(cx - fromCx);
          if (score < bestScore) {
            bestScore = score;
            best = el;
          }
        }
      }
    }
  }
  return best;
}

export function moveGamepadFocus(direction) {
  let candidates = getCandidates();
  if (candidates.length === 0) return false;

  const from = getGamepadFocus();
  if (!from || !candidates.includes(from)) {
    setGamepadFocus(pickInitial(candidates, getScopeRoot()));
    return true;
  }
  const horizontal = direction === "left" || direction === "right";
  if (horizontal && nudgeValue(from, direction)) return true;

  // The side menu is a place of its own: left from the edge of the page opens
  // it on the current section, right goes back to where the viewer was.
  const rail = candidates.filter((el) => el.closest(RAIL_SELECTOR));
  if (rail.length > 0) {
    if (rail.includes(from)) {
      if (direction === "right") {
        const content = candidates.filter((el) => !rail.includes(el));
        const back = content.includes(lastContentEl)
          ? lastContentEl
          : pickInitial(content);
        if (back) setGamepadFocus(back);
        return !!back;
      }
      candidates = rail;
    } else {
      candidates = candidates.filter((el) => !rail.includes(el));
    }
  }

  // Scrolling rows: rows scrolled out of view lie underneath the stage, so look
  // inside the list first and leave it only from its first or last row.
  const flow = from.closest('[data-nav-zone="flow"]');
  if (flow) {
    const inside = candidates.filter((el) => flow.contains(el));
    const best = nearest(from, inside, direction);
    if (best) {
      setGamepadFocus(best);
      return true;
    }
    candidates = candidates.filter((el) => !flow.contains(el));
  }

  // Side-by-side panes (keyboard | results): up and down stay in their pane,
  // left and right only cross over at its edge.
  const zone = flow ? null : from.closest("[data-nav-zone]");
  if (zone) {
    const inside = candidates.filter((el) => zone.contains(el));
    const sign = direction === "right" ? 1 : -1;
    const box = from.getBoundingClientRect();
    const more =
      !horizontal ||
      inside.some((el) => {
        const r = el.getBoundingClientRect();
        return (
          el !== from &&
          (r.left + r.width / 2 - box.left - box.width / 2) * sign > 4 &&
          Math.min(box.bottom, r.bottom) - Math.max(box.top, r.top) > 2
        );
      });
    if (more) candidates = inside;
  }

  const best = nearest(from, candidates, direction);
  if (best) {
    setGamepadFocus(best);
    return true;
  }
  if (direction === "left" && rail.length > 0 && !rail.includes(from)) {
    setGamepadFocus(
      rail.find((el) => el.matches(".tv-nav-pill--active")) ||
        rail.find((el) => el.matches(".tv-nav-pill")) ||
        rail[0],
    );
    return true;
  }
  return false;
}

export function ensureInitialFocus() {
  const cur = getGamepadFocus();
  const scope = getScopeRoot();
  if (cur && isVisible(cur)) {
    if (scope === document || scope.contains(cur)) return;
  }
  setGamepadFocus(pickInitial(getCandidates(), scope));
}
