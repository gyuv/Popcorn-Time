import { useCallback, useEffect, useRef, useState } from "react";
import { FIND_VIDEO_EXPR } from "./playerResume";
import { isWebApp } from "./platform";
import {
  buildPlaybackCheckScript,
  getTitleServer,
  probeServer,
  rankServers,
  readPlayerMessage,
  recordServer,
  setTitleServer,
} from "./serverFinder";

const PROBE_BUDGET_MS = 2600; // stop waiting for slow servers after this
const LOAD_TIMEOUT_MS = 10000; // player page never finished loading
const STREAM_TIMEOUT_MS = 6500; // apps: page loaded but no video appeared
const WEB_SETTLE_MS = 1600; // web: give the player a moment before revealing it
const MAX_AUTO_TRIES = 6;
const TRUST_AFTER_MS = 120000; // still watching after this → it works

const CHECK_JS = buildPlaybackCheckScript(FIND_VIDEO_EXPR);
const IDLE = {
  phase: "idle",
  session: null,
  servers: [],
  current: null,
  confirmed: false,
  attempt: 0,
};

/**
 * Finds a working server for the current title.
 *
 * Phases: idle → analysing (which servers answer?) → trying (does this one
 * play?) → ready, or none when nothing answered.
 *
 * Apps can see the stream or the <video>, so a server is only shown once it
 * plays. In browsers the player is a cross-origin iframe: a server is shown
 * once it has loaded, `confirmed` turns true if the player reports playback,
 * and the viewer can move on with next().
 */
export function useServerFinder({
  playing,
  suspended, // another mechanism picks the stream (HiAnime, custom catalogues)
  sessionKey, // changes for every movie/episode
  titleKey, // same for all episodes of a show
  isMovie,
  isAnime,
  language,
  wantsMultiAudio,
  selectServer, // (key) => void, points the player at a server
  webviewRef,
  streamUrl, // stream captured by the native side, if any
  sourceError, // the server needs an ID this title doesn't have
}) {
  const [view, setView] = useState(IDLE);
  const runRef = useRef(0);
  const orderRef = useRef([]);
  const triedRef = useRef(new Set());
  const loadedRef = useRef(null); // first server that at least loaded
  const autoTriesRef = useRef(0);
  const manualRef = useRef(false);
  const pendingPickRef = useRef(null); // chosen while suspended
  const abortRef = useRef(null);

  // Latest props for callbacks that outlive a render.
  const props = useRef({});
  props.current = {
    sessionKey,
    titleKey,
    isMovie,
    isAnime,
    language,
    wantsMultiAudio,
    selectServer,
  };

  const mark = (key, state) =>
    setView((v) => ({
      ...v,
      servers: v.servers.map((s) => (s.key === key ? { ...s, state } : s)),
    }));

  const tryServer = useCallback((key, { manual = false } = {}) => {
    manualRef.current = manual;
    props.current.selectServer(key);
    setView((v) => ({
      ...v,
      phase: "trying",
      current: key,
      confirmed: false,
      attempt: v.attempt + 1,
      servers: v.servers.map((s) =>
        s.key === key
          ? { ...s, state: "trying" }
          : s.state === "trying"
            ? { ...s, state: "failed" }
            : s,
      ),
    }));
  }, []);

  const tryNext = useCallback(() => {
    const next = orderRef.current.find((s) => !triedRef.current.has(s.key));
    if (next && autoTriesRef.current < MAX_AUTO_TRIES) {
      autoTriesRef.current += 1;
      tryServer(next.key);
      return;
    }
    // Nothing was confirmed: show the first one that loaded rather than nothing.
    const fallback = loadedRef.current;
    if (fallback) props.current.selectServer(fallback);
    setView((v) => ({
      ...v,
      phase: fallback ? "ready" : "none",
      current: fallback || v.current,
      confirmed: false,
    }));
  }, [tryServer]);

  const start = useCallback(() => {
    const run = ++runRef.current;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    triedRef.current = new Set();
    loadedRef.current = null;
    autoTriesRef.current = 0;

    const chosen = pendingPickRef.current;
    if (chosen) {
      pendingPickRef.current = null;
      orderRef.current = rankServers(props.current);
      setView((v) => ({
        ...IDLE,
        session: props.current.sessionKey,
        attempt: v.attempt,
        servers: orderRef.current.map((s) => ({ ...s, state: "checking" })),
      }));
      tryServer(chosen, { manual: true });
      return;
    }

    const probes = {};
    const list = rankServers(props.current);
    const remembered = getTitleServer(props.current.titleKey);
    setView((v) => ({
      ...IDLE,
      session: props.current.sessionKey,
      attempt: v.attempt,
      phase: "analysing",
      servers: list.map((s) => ({ ...s, state: "checking" })),
    }));

    let finished = false;
    const finish = () => {
      if (finished || run !== runRef.current) return;
      finished = true;
      clearTimeout(budget);
      // If every probe failed the check itself is blocked, so ignore it.
      const usable = Object.values(probes).some((p) => p.online);
      orderRef.current = rankServers({
        ...props.current,
        probes: usable ? probes : {},
      });
      tryNext();
    };
    const budget = setTimeout(finish, PROBE_BUDGET_MS);

    let pending = list.length;
    list.forEach((s) =>
      probeServer(s.key, ctrl.signal).then((result) => {
        if (run !== runRef.current || ctrl.signal.aborted) return;
        probes[s.key] = result;
        if (!finished) mark(s.key, result.online ? "online" : "offline");
        pending -= 1;
        // A server that already worked for this title goes straight on.
        if (s.key === remembered && result.online) setTimeout(finish, 350);
        else if (pending === 0) setTimeout(finish, 500);
      }),
    );
  }, [tryNext, tryServer]);

  // Start for every new movie or episode, stop when playback stops.
  useEffect(() => {
    if (!playing || suspended) {
      runRef.current += 1;
      abortRef.current?.abort();
      setView((v) => (v === IDLE ? v : IDLE));
      return;
    }
    start();
    return () => {
      runRef.current += 1;
      abortRef.current?.abort();
    };
  }, [playing, suspended, sessionKey, start]);

  const settle = useCallback((key, confirmed) => {
    autoTriesRef.current = 0;
    if (confirmed) {
      recordServer(key, true);
      setTitleServer(props.current.titleKey, key);
    }
    setView((v) =>
      v.current === key ? { ...v, phase: "ready", confirmed } : v,
    );
    mark(key, "chosen");
  }, []);

  const fail = useCallback(
    (key) => {
      recordServer(key, false);
      triedRef.current.add(key);
      mark(key, "failed");
      tryNext();
    },
    [tryNext],
  );

  // Watch the server being tried.
  const { phase, current, attempt, confirmed } = view;
  useEffect(() => {
    if (phase !== "trying") return;
    const wv = webviewRef.current;
    const web = isWebApp();
    let done = false;
    let stageTimer = null;
    let poll = null;

    const end = (action) => {
      if (done) return;
      done = true;
      action();
    };
    const works = () => end(() => settle(current, true));
    const fails = () => end(() => fail(current));

    const onLoad = () => {
      if (done) return;
      if (!loadedRef.current) loadedRef.current = current;
      clearTimeout(stageTimer);
      stageTimer = setTimeout(
        () =>
          web || manualRef.current
            ? end(() => settle(current, false))
            : fails(),
        web ? WEB_SETTLE_MS : STREAM_TIMEOUT_MS,
      );
    };
    const onError = (e) => {
      if (e?.errorCode === -3) return; // aborted by our own server switch
      fails();
    };
    wv?.addEventListener("did-finish-load", onLoad);
    wv?.addEventListener("did-fail-load", onError);
    stageTimer = setTimeout(fails, LOAD_TIMEOUT_MS);

    if (!web) {
      poll = setInterval(async () => {
        try {
          const state = await wv?.executeJavaScript(CHECK_JS);
          if (state === "playing") return works();
          if (state === "error") return fails();
          // Desktop only: also looks inside nested frames.
          const progress = await window.electron?.queryVideoProgress?.(
            wv?.getWebContentsId?.(),
          );
          if (progress?.duration > 0) works();
        } catch {}
      }, 1000);
    }

    return () => {
      done = true;
      clearTimeout(stageTimer);
      clearInterval(poll);
      wv?.removeEventListener("did-finish-load", onLoad);
      wv?.removeEventListener("did-fail-load", onError);
    };
  }, [phase, current, attempt, settle, fail, webviewRef]);

  useEffect(() => {
    if (phase === "trying" && sourceError) fail(current);
  }, [phase, sourceError, current, fail]);

  // The native side captured a video stream from this player.
  useEffect(() => {
    if (!streamUrl || confirmed) return;
    if (phase === "trying" || phase === "ready") settle(current, true);
  }, [streamUrl, phase, current, confirmed, settle]);

  // Some players report playback to the page that embeds them.
  useEffect(() => {
    if ((phase !== "trying" && phase !== "ready") || confirmed) return;
    const onMessage = (e) => {
      if (!webviewRef.current?.ownsWindow?.(e.source)) return;
      const state = readPlayerMessage(e.data);
      if (state === "playing") settle(current, true);
      else if (state === "error" && phase === "trying") fail(current);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [phase, current, confirmed, settle, fail, webviewRef]);

  // Nobody keeps watching a broken player, so time spent counts as proof.
  useEffect(() => {
    if (phase !== "ready" || confirmed) return;
    const t = setTimeout(() => settle(current, true), TRUST_AFTER_MS);
    return () => clearTimeout(t);
  }, [phase, current, confirmed, settle]);

  const next = useCallback(() => {
    if (!current || phase === "idle") return;
    if (!confirmed) recordServer(current, false);
    setTitleServer(props.current.titleKey, null);
    triedRef.current.add(current);
    loadedRef.current = null;
    autoTriesRef.current = 0;
    // Been through them all: start the round again.
    if (orderRef.current.every((s) => triedRef.current.has(s.key)))
      triedRef.current = new Set([current]);
    tryNext();
  }, [current, phase, confirmed, tryNext]);

  const pick = useCallback(
    (key) => {
      if (suspended) {
        // Leaving the other mechanism restarts the finder, which reads this.
        pendingPickRef.current = key;
        props.current.selectServer(key);
        return;
      }
      runRef.current += 1; // cancels an analysis still in progress
      if (orderRef.current.length === 0)
        orderRef.current = rankServers(props.current);
      autoTriesRef.current = 0;
      tryServer(key, { manual: true });
    },
    [tryServer, suspended],
  );

  const keep = useCallback(() => {
    if (phase === "trying") settle(current, false);
  }, [phase, current, settle]);

  // The start effect runs after the first render of a new title. Report it as
  // analysing already, so no player opens the default server in between.
  const starting = playing && !suspended && view.session !== sessionKey;
  const shown = starting ? "analysing" : phase;

  return {
    ...view,
    phase: shown,
    active: shown !== "idle",
    checking: shown === "analysing" || shown === "trying" || shown === "none",
    next,
    pick,
    keep,
    retry: start,
  };
}
