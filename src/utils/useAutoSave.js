import { useEffect, useRef } from "react";

export const SETTINGS_SAVED_EVENT = "popcorntime:settings-saved";

/** Tell the app a setting was stored, so open screens can apply it at once. */
export const announceSaved = () =>
  window.dispatchEvent(new CustomEvent(SETTINGS_SAVED_EVENT));

/**
 * Stores settings as soon as they change; there is no Save button.
 *
 * @param {() => void} save   writes the current values
 * @param {any[]} values      values to watch
 * @param {object} [options]
 * @param {number} [options.delay]  wait for a pause in typing (ms)
 * @param {boolean} [options.ready] false while stored values are still loading
 */
export function useAutoSave(save, values, { delay = 0, ready = true } = {}) {
  const saveRef = useRef(save);
  saveRef.current = save;
  const previous = useRef(values);
  const wasReady = useRef(ready);
  const pending = useRef(false);

  useEffect(() => {
    const changed = values.some((v, i) => !Object.is(v, previous.current[i]));
    previous.current = values;
    // Values that just finished loading are not a change made by the user.
    if (!wasReady.current) {
      wasReady.current = ready;
      return;
    }
    if (!changed) return;
    pending.current = true;
    const commit = () => {
      pending.current = false;
      saveRef.current();
      announceSaved();
    };
    if (!delay) {
      commit();
      return;
    }
    const t = setTimeout(commit, delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...values, ready]);

  // Leaving the page mid-typing must not lose the last edit.
  useEffect(
    () => () => {
      if (!pending.current) return;
      saveRef.current();
      announceSaved();
    },
    [],
  );
}
