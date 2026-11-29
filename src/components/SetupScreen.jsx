import { useState, useEffect, useRef } from "react";
import { StreambertLogo, PlayIcon } from "./Icons";
import { setGamepadFocus } from "../utils/gamepadSpatialNav";
import { isAndroidTv, openExternalUrl } from "../utils/platform";
import { validateTmdbToken, normalizeTmdbToken } from "../utils/api";

const BUILTIN_TMDB_TOKEN =
  "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIyOGM4ZGIwOTFiNzk5NjRmYzM4MGQ4NzRmNTU5NGU4NSIsIm5iZiI6MTc5NTQxNTA3NS4zNDA5OTk4LCJzdWIiOiI2YjAzZGMyM2Y1NzE3MzY1YTI1MTMyODMiLCJzY29wZXMiOlsiYXBpX3JlYWQiXSwidmVyc2lvbiI6MX0.a317oAhtSgQ3eMZ36yl2Coxa4zebzEtv5A5ZrcTr7H0";

function errorMessage(reason, status) {
  switch (reason) {
    case "invalid_token":
      return {
        title: "Invalid token",
        body: "TMDB rejected the token (401 Unauthorized). Make sure you copied the long JWT Read Access Token, not the shorter API Key.",
      };
    case "forbidden":
      return {
        title: "Access denied",
        body: "TMDB returned 403 Forbidden. Your account may be suspended or the token may have been revoked.",
      };
    case "timeout":
      return {
        title: "Request timed out",
        body: "TMDB took too long to respond. Check your internet connection and try again.",
      };
    case "unreachable":
      return {
        title: "Cannot reach TMDB",
        body: "No connection to api.themoviedb.org. Check your internet connection.",
      };
    default:
      return {
        title: "Something went wrong",
        body: `TMDB returned an unexpected error${status ? ` (HTTP ${status})` : ""}. Try again in a moment.`,
      };
  }
}

function ExternalLink({ href, className, children }) {
  return (
    <a
      className={className}
      href={href}
      onClick={(e) => {
        e.preventDefault();
        openExternalUrl(href);
      }}
    >
      {children}
    </a>
  );
}

export default function SetupScreen({ onSave, onSkip }) {
  const [key, setKey] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(null); // { title, body }
  const inputRef = useRef(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      if (isAndroidTv()) {
        if (inputRef.current) setGamepadFocus(inputRef.current, { scroll: false });
      } else {
        window.focus();
        inputRef.current?.focus();
      }
    }, 50);
    return () => clearTimeout(t);
  }, []);

  const handleSubmit = async (overrideToken) => {
    const token = normalizeTmdbToken(
      typeof overrideToken === "string" ? overrideToken : key,
    );
    if (!token) return;
    setChecking(true);
    setError(null);
    const result = await validateTmdbToken(token);
    setChecking(false);
    if (result.ok) {
      onSave(result.token || token);
    } else {
      setError(errorMessage(result.reason, result.status));
    }
  };

  const handleRestoreSaved = async () => {
    const backup =
      (await window.electron?.getSavedTokenBackup?.()) || BUILTIN_TMDB_TOKEN;
    setKey(backup);
    await handleSubmit(backup);
  };

  return (
    <div className="apikey-modal">
      <div className="apikey-box">
        <div className="apikey-logo">
          <StreambertLogo />
        </div>
        <div className="apikey-title">POPCORN-TIME</div>
        <p className="apikey-sub">
          Enter your <strong>free</strong> TMDB{" "}
          <strong>Read Access Token</strong> to get started.
          <br />
          Go to{" "}
          <ExternalLink
            className="apikey-link"
            href="https://www.themoviedb.org/settings/api"
          >
            themoviedb.org → Settings → API
          </ExternalLink>{" "}
          and copy the <em>API Read Access Token</em> (the long JWT, not the
          shorter API Key below).
          <br />
          <ExternalLink
            className="apikey-link"
            href="https://github.com/truelockmc/streambert/blob/main/tmdb-tutorial.md"
          >
            Step-by-step guide on how to get that Token
          </ExternalLink>
        </p>
        <input
          className={`apikey-input${error ? " apikey-input-error" : ""}`}
          placeholder="Paste your TMDB Read Access Token (eyJ...)..."
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && !checking && handleSubmit()}
          ref={inputRef}
          disabled={checking}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            borderColor: error ? "#f44336" : focused ? "var(--red)" : undefined,
          }}
        />

        {error && (
          <div className="apikey-error-box">
            <div className="apikey-error-title">⚠ {error.title}</div>
            <div className="apikey-error-body">{error.body}</div>
          </div>
        )}

        <button
          className="btn btn-primary"
          style={{
            width: "100%",
            justifyContent: "center",
            padding: "13px",
            marginTop: error ? 0 : undefined,
          }}
          onClick={handleSubmit}
          disabled={!key.trim() || checking}
        >
          {checking ? (
            <>
              <span className="apikey-spinner" /> Checking…
            </>
          ) : (
            <>
              <PlayIcon /> Let's go
            </>
          )}
        </button>

        <button
          className="btn btn-secondary"
          style={{
            width: "100%",
            justifyContent: "center",
            padding: "11px",
            marginTop: 10,
          }}
          onClick={handleRestoreSaved}
          disabled={checking}
        >
          Use Built-in / Saved Token
        </button>

        {onSkip && (
          <button
            onClick={onSkip}
            style={{
              marginTop: 14,
              background: "none",
              border: "none",
              color: "var(--text3)",
              fontSize: 13,
              cursor: "pointer",
              padding: "6px 0",
              width: "100%",
              textAlign: "center",
              transition: "color 0.2s",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "var(--text2)")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text3)")}
          >
            Skip for now
          </button>
        )}
      </div>
    </div>
  );
}
