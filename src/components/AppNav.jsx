import { useState, useRef, useEffect, useCallback } from "react";
import { imgUrl } from "../utils/api";
import { useSeasonalEvent } from "../components/seasonalEvents.jsx";
import {
  isAndroidTv,
  isElectronDesktop,
  isIosStandalone,
  isWebApp,
} from "../utils/platform";
import { loadTvPrefs } from "../utils/tvPrefs";
import { EMPTY_FILTERS, setBrowseFilters } from "../utils/browse";
import {
  StreambertLogo,
  HomeIcon,
  SearchIcon,
  HistoryIcon,
  FilmIcon,
  TVIcon,
  SparkIcon,
  BookmarkIcon,
  SettingsIcon,
  SlidersIcon,
  DownloadsQueueIcon,
  QuitIcon,
  BackIcon,
  CloseIcon,
  HelpIcon,
  PhoneInstallIcon,
} from "./Icons";

const BROWSE_LINKS = [
  { category: "all", label: "Discover", Icon: HomeIcon },
  { category: "movie", label: "Movies", Icon: FilmIcon },
  { category: "tv", label: "Series", Icon: TVIcon },
  { category: "anime", label: "Anime", Icon: SparkIcon },
];

/** Movies / Series / Anime navigation, shared by the web header and the TV bar. */
function useBrowse(page, onNavigate) {
  const [category, setCategory] = useState(() => loadTvPrefs().category);

  useEffect(() => {
    const onPrefs = (e) => setCategory((e.detail || loadTvPrefs()).category);
    window.addEventListener("popcorntime:tv-prefs-changed", onPrefs);
    return () =>
      window.removeEventListener("popcorntime:tv-prefs-changed", onPrefs);
  }, []);

  const browse = (next) => {
    setBrowseFilters(
      next === "all" ? EMPTY_FILTERS : { ...EMPTY_FILTERS, category: next },
    );
    if (page !== "home") onNavigate("home");
    else document.querySelector(".main")?.scrollTo?.(0, 0);
  };

  return { category, browse };
}

export default function AppNav(props) {
  return isAndroidTv() ? <TvTopBar {...props} /> : <HeaderNav {...props} />;
}

/** Top header (all sizes) plus the labelled bottom bar used on phones. */
function HeaderNav({
  page,
  onNavigate,
  onSearch,
  savedList,
  activeDownloads,
  onReorderSaved,
  onRemoveSaved,
  canGoBack,
  onBack,
  onShowShortcuts,
  onOpenIosGuide,
  onUpdate,
  isMac,
}) {
  const desktop = isElectronDesktop();
  const seasonalEvent = useSeasonalEvent();
  const { category, browse } = useBrowse(page, onNavigate);
  const [scrolled, setScrolled] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  // The header floats transparently over artwork and turns solid on scroll.
  useEffect(() => {
    const main = document.querySelector(".main");
    if (!main) return;
    const onScroll = () => setScrolled(main.scrollTop > 24);
    onScroll();
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setListOpen(false), [page]);

  const closeList = useCallback(() => setListOpen(false), []);

  const browseLinks = BROWSE_LINKS.map((l) => ({
    key: l.category,
    label: l.label,
    Icon: l.Icon,
    active: page === "home" && category === l.category,
    onClick: () => browse(l.category),
  }));
  const libraryLink = {
    key: "library",
    label: "Library",
    Icon: HistoryIcon,
    active: page === "history",
    onClick: () => onNavigate("history"),
  };

  return (
    <>
      <header
        className={`app-header${scrolled ? " app-header--solid" : ""}${isMac ? " app-header--mac" : ""}`}
      >
        {canGoBack && (
          <IconBtn onClick={onBack} label="Back" hint="Ctrl+Z">
            <BackIcon />
          </IconBtn>
        )}
        <button
          className="app-brand"
          onClick={() => browse("all")}
          aria-label="Popcorn-Time home"
        >
          <span className="app-brand-logo">
            <StreambertLogo />
            {seasonalEvent && seasonalEvent.render()}
          </span>
          <span className="app-brand-name">
            popcorn<b>time</b>
          </span>
        </button>

        <nav className="app-links" aria-label="Main">
          {[...browseLinks, libraryLink].map((l) => (
            <button
              key={l.key}
              className={`app-link${l.active ? " app-link--active" : ""}`}
              aria-current={l.active ? "page" : undefined}
              onClick={l.onClick}
            >
              {l.label}
            </button>
          ))}
          {desktop && (
            <button
              className={`app-link${page === "downloads" ? " app-link--active" : ""}`}
              onClick={() => onNavigate("downloads")}
            >
              Downloads
              {activeDownloads > 0 && (
                <span className="app-count">{activeDownloads}</span>
              )}
            </button>
          )}
        </nav>

        <div className="app-actions">
          {onUpdate && (
            <button className="app-update" onClick={onUpdate}>
              Update
            </button>
          )}
          <IconBtn onClick={onSearch} label="Search" hint="/">
            <SearchIcon size={20} />
          </IconBtn>
          <div className="app-list-wrap">
            <IconBtn
              onClick={() => setListOpen((o) => !o)}
              label="My list"
              active={listOpen}
              expanded={listOpen}
            >
              <BookmarkIcon size={19} />
              {savedList.length > 0 && (
                <span className="app-count app-count--dot">
                  {savedList.length}
                </span>
              )}
            </IconBtn>
            {listOpen && (
              <MyListPopover
                items={savedList}
                onClose={closeList}
                onOpen={(item) =>
                  onNavigate(item.media_type === "tv" ? "tv" : "movie", item)
                }
                onReorder={onReorderSaved}
                onRemove={onRemoveSaved}
              />
            )}
          </div>
          {isWebApp() && !isIosStandalone() && onOpenIosGuide && (
            <IconBtn
              onClick={onOpenIosGuide}
              label="Install on iPhone or iPad"
              className="app-icon-btn--ios"
            >
              <PhoneInstallIcon size={19} />
            </IconBtn>
          )}
          {desktop && (
            <IconBtn onClick={onShowShortcuts} label="Help & shortcuts" hint="?">
              <HelpIcon />
            </IconBtn>
          )}
          <IconBtn
            onClick={() => onNavigate("settings")}
            label="Settings"
            active={page === "settings"}
          >
            <SettingsIcon size={19} />
          </IconBtn>
          {desktop && (
            <IconBtn
              onClick={() => window.electron?.quitApp?.()}
              label="Quit app"
              className="app-icon-btn--quit"
            >
              <QuitIcon />
            </IconBtn>
          )}
        </div>
      </header>

      <nav className="bottom-nav" aria-label="Main">
        {[...browseLinks, libraryLink].map((l) => (
          <button
            key={l.key}
            className={`bottom-nav-item${l.active ? " bottom-nav-item--active" : ""}`}
            aria-current={l.active ? "page" : undefined}
            onClick={l.onClick}
          >
            <l.Icon size={21} />
            <span>{l.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

function IconBtn({ onClick, label, hint, active, expanded, className, children }) {
  return (
    <button
      className={`app-icon-btn${active ? " app-icon-btn--active" : ""}${className ? ` ${className}` : ""}`}
      onClick={onClick}
      aria-label={label}
      aria-expanded={expanded}
      title={hint ? `${label} (${hint})` : label}
    >
      {children}
    </button>
  );
}

/** Watchlist quick access: open, drag to reorder, or remove from any page. */
function MyListPopover({ items, onClose, onOpen, onReorder, onRemove }) {
  const ref = useRef(null);
  const dragIndex = useRef(null);
  const [dropIndex, setDropIndex] = useState(null);

  useEffect(() => {
    const onDown = (e) => {
      if (!ref.current?.parentElement?.contains(e.target)) onClose();
    };
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const drop = (e, to) => {
    e.preventDefault();
    const from = dragIndex.current;
    dragIndex.current = null;
    setDropIndex(null);
    if (from === null || from === to) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next.map((i) => `${i.media_type}_${i.id}`));
  };

  return (
    <div className="pop-menu my-list" ref={ref} role="dialog" aria-label="My list">
      <div className="my-list-head">
        <span>My list</span>
        <button
          className="app-icon-btn"
          data-gamepad-close="1"
          aria-label="Close"
          onClick={onClose}
        >
          <CloseIcon size={16} />
        </button>
      </div>
      {items.length === 0 ? (
        <p className="my-list-empty">
          Tap the bookmark on any poster to keep it here.
        </p>
      ) : (
        <>
          <div className="my-list-grid">
            {items.map((item, index) => {
              const title = item.title || item.name;
              return (
                <div
                  key={`${item.media_type}_${item.id}`}
                  className={`my-list-item${dropIndex === index ? " my-list-item--drop" : ""}`}
                  draggable
                  onDragStart={(e) => {
                    dragIndex.current = index;
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnter={() => setDropIndex(index)}
                  onDragOver={(e) => e.preventDefault()}
                  onDragEnd={() => setDropIndex(null)}
                  onDrop={(e) => drop(e, index)}
                >
                  <button
                    className="my-list-open"
                    onClick={() => onOpen(item)}
                    title={title}
                    aria-label={title}
                  >
                    {item.poster_path ? (
                      <img
                        src={imgUrl(item.poster_path, "w185")}
                        alt=""
                        draggable={false}
                        loading="lazy"
                      />
                    ) : (
                      <FilmIcon />
                    )}
                  </button>
                  <button
                    className="my-list-remove"
                    onClick={() => onRemove?.(item)}
                    aria-label={`Remove ${title}`}
                  >
                    <CloseIcon size={12} />
                  </button>
                </div>
              );
            })}
          </div>
          <p className="my-list-empty my-list-hint">Drag posters to reorder.</p>
        </>
      )}
    </div>
  );
}

// The menu is narrow, so the clock leaves out "AM" and "PM".
const railTime = () =>
  new Date()
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    .replace(/[^\d:.]/g, "");

function TvTopBar({
  page,
  onNavigate,
  onSearch,
  canGoBack,
  onBack,
  onOpenPrefs,
  onUpdate,
}) {
  const { category, browse } = useBrowse(page, onNavigate);
  const [clock, setClock] = useState(() =>
    railTime(),
  );
  useEffect(() => {
    const t = setInterval(() => {
      setClock(railTime());
    }, 30000);
    return () => clearInterval(t);
  }, []);

  const link = (key, label, Icon, onClick, { active, className, aria } = {}) => (
    <button
      key={key}
      className={`tv-nav-pill${active ? " tv-nav-pill--active" : ""}${className ? ` ${className}` : ""}`}
      onClick={onClick}
      aria-label={aria}
    >
      <Icon size={21} />
      <span>{label}</span>
    </button>
  );

  // A side menu: icons only, until the remote moves into it.
  return (
    <header className="tv-topbar">
      <div className="tv-brand" data-gamepad-ignore>
        <div className="tv-brand-logo">
          <StreambertLogo />
        </div>
        <span className="app-brand-name">
          popcorn<b>time</b>
        </span>
      </div>

      <nav className="tv-topbar-nav" aria-label="Main">
        {canGoBack && link("back", "Back", BackIcon, onBack)}
        {link("search", "Search", SearchIcon, onSearch, { aria: "Search" })}
        {BROWSE_LINKS.map((l) =>
          link(l.category, l.label, l.Icon, () => browse(l.category), {
            active: page === "home" && category === l.category,
          }),
        )}
        {link("library", "Library", HistoryIcon, () => onNavigate("history"), {
          active: page === "history",
        })}
      </nav>

      <div className="tv-topbar-right">
        {onUpdate &&
          link("update", "Update", DownloadsQueueIcon, onUpdate, {
            className: "app-update",
          })}
        {link("prefs", "Preferences", SlidersIcon, onOpenPrefs, {
          aria: "TV preferences",
        })}
        {link("settings", "Settings", SettingsIcon, () => onNavigate("settings"), {
          active: page === "settings",
          aria: "Settings",
        })}
        <span className="tv-clock">{clock}</span>
      </div>
    </header>
  );
}
