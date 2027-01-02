import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Downloads and installs an update inside the app.
 *
 * Phases: idle → downloading → installing (the app restarts) or opened (the
 * system installer took over), permission (waiting for Android's one-time
 * approval, continues by itself afterwards) and error.
 */
export function useAppUpdate(updateInfo) {
  const [format, setFormat] = useState(null);
  const [phase, setPhase] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const runRef = useRef(0);

  useEffect(() => {
    let mounted = true;
    window.electron?.detectUpdateFormat?.().then((f) => mounted && setFormat(f));
    const handler = window.electron?.onUpdateProgress?.((d) =>
      setProgress(Math.round(d?.percent ?? 0)),
    );
    return () => {
      mounted = false;
      if (handler) window.electron?.offUpdateProgress?.(handler);
    };
  }, []);

  const assets = updateInfo?.assets;
  const url =
    (format &&
      (assets?.[format] || (format.startsWith("apk") && assets?.apk))) ||
    null;

  const install = useCallback(async () => {
    if (!url) return;
    const run = ++runRef.current;
    setPhase("downloading");
    setProgress(0);
    setError("");
    let result;
    try {
      result = await window.electron.downloadAndInstallUpdate({ url, format });
    } catch (e) {
      result = { ok: false, error: e?.message };
    }
    if (run !== runRef.current) return; // cancelled meanwhile
    if (result?.ok) {
      setPhase(
        format === "dmg" || format.startsWith("apk") ? "opened" : "installing",
      );
    } else if (result?.needsPermission) {
      setPhase("permission");
    } else {
      setError(result?.error || "The update could not be installed.");
      setPhase("error");
    }
  }, [url, format]);

  const cancel = useCallback(() => {
    runRef.current += 1;
    window.electron?.cancelUpdate?.();
    setPhase("idle");
  }, []);

  // Back from Android's permission screen or installer.
  useEffect(() => {
    if (phase !== "permission" && phase !== "opened") return;
    const onResume = () => {
      // Only carry on if it was allowed; asking again at once would be a trap.
      if (phase === "permission" && window.electron?.canInstallUpdates?.())
        install();
      else setPhase("idle");
    };
    window.addEventListener("popcorntime:app-resumed", onResume);
    return () => window.removeEventListener("popcorntime:app-resumed", onResume);
  }, [phase, install]);

  return {
    phase,
    progress,
    error,
    format,
    canInstall: !!url,
    busy: phase === "downloading" || phase === "installing",
    install,
    cancel,
  };
}
