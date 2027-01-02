import { useState, useEffect, useRef } from "react";
import { CATEGORIES, GENRES, RATINGS, SORTS } from "../../utils/discover";
import { PREFERRED_LANGUAGES } from "../../utils/tvPrefs";
import { EMPTY_FILTERS } from "../../utils/browse";
import {
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  GlobeIcon,
  SearchIcon,
  SortIcon,
  StarIcon,
} from "../Icons";

/** Pill that opens a list: a popover on large screens, a sheet on phones. */
function FilterMenu({
  id,
  label,
  icon,
  active,
  open,
  setOpen,
  options,
  onPick,
  multi,
}) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(null);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  return (
    <div className="filter-menu" ref={ref}>
      <button
        className={`pill${active ? " pill--on" : ""}`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(open ? null : id)}
      >
        {icon}
        <span>{label}</span>
        <ChevronDownIcon size={15} />
      </button>
      {open && (
        <>
          <div className="sheet-scrim" onClick={() => setOpen(null)} />
          <div className="pop-menu filter-pop">
            <div className="filter-pop-head">
              <span>{id}</span>
              <button
                className="app-icon-btn"
                data-gamepad-close="1"
                aria-label="Close"
                onClick={() => setOpen(null)}
              >
                <CloseIcon size={16} />
              </button>
            </div>
            {options.map((o) => (
              <button
                key={o.value}
                className={`filter-option${o.on ? " filter-option--on" : ""}`}
                aria-pressed={o.on}
                onClick={() => {
                  onPick(o.value);
                  if (!multi) setOpen(null);
                }}
              >
                <span>{o.label}</span>
                {o.on && <CheckIcon size={14} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function FilterBar({
  title,
  count,
  prefs,
  languages,
  onFilter,
  onToggleLanguage,
  onClearLanguages,
  onSearch,
}) {
  const [open, setOpen] = useState(null);
  const genre = GENRES.find((g) => g.id === prefs.genreId);
  const rating = RATINGS.find((r) => r.value === prefs.minRating);
  const sort = SORTS.find((s) => s.id === prefs.sortBy) || SORTS[0];
  const langLabel =
    languages.length === 0
      ? "All languages"
      : languages.length === 1
        ? PREFERRED_LANGUAGES.find((l) => l.code === languages[0])?.label ||
          languages[0]
        : `${languages.length} languages`;
  const dirty =
    languages.length > 0 ||
    Object.keys(EMPTY_FILTERS).some((k) => prefs[k] !== EMPTY_FILTERS[k]);

  return (
    <div className="browse-head">
      <div className="browse-top">
        <h2 className="browse-title">
          {title}
          <i>.</i>
        </h2>
        {count && <span className="browse-count">{count}</span>}
        <button className="browse-search" onClick={onSearch}>
          <SearchIcon size={18} />
          <span>Search movies and series</span>
          <kbd>/</kbd>
        </button>
      </div>
      <div className="browse-filters">
        <div className="pill-row">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              className={`pill${prefs.category === c.id ? " pill--solid" : ""}`}
              aria-pressed={prefs.category === c.id}
              onClick={() => onFilter({ category: c.id })}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="pill-row pill-row--menus">
          <FilterMenu
            id="Genre"
            label={genre?.label || "All Genres"}
            active={prefs.genreId !== "all"}
            open={open === "Genre"}
            setOpen={setOpen}
            options={GENRES.map((g) => ({
              value: g.id,
              label: g.label,
              on: g.id === prefs.genreId,
            }))}
            onPick={(genreId) => onFilter({ genreId })}
          />
          <FilterMenu
            id="Language"
            icon={<GlobeIcon size={15} />}
            label={langLabel}
            multi
            active={languages.length > 0}
            open={open === "Language"}
            setOpen={setOpen}
            options={[
              { value: "", label: "All languages", on: languages.length === 0 },
              ...PREFERRED_LANGUAGES.map((l) => ({
                value: l.code,
                label: l.label,
                on: languages.includes(l.code),
              })),
            ]}
            onPick={(code) =>
              code ? onToggleLanguage(code) : onClearLanguages()
            }
          />
          <FilterMenu
            id="Rating"
            icon={<StarIcon size={14} />}
            label={prefs.minRating > 0 ? rating?.label : "Rating"}
            active={prefs.minRating > 0}
            open={open === "Rating"}
            setOpen={setOpen}
            options={RATINGS.map((r) => ({
              value: r.value,
              label: r.value === 0 ? "Any rating" : r.label,
              on: r.value === prefs.minRating,
            }))}
            onPick={(minRating) => onFilter({ minRating })}
          />
          <FilterMenu
            id="Sort by"
            icon={<SortIcon size={15} />}
            label={sort.label}
            active={prefs.sortBy !== EMPTY_FILTERS.sortBy}
            open={open === "Sort by"}
            setOpen={setOpen}
            options={SORTS.map((s) => ({
              value: s.id,
              label: s.label,
              on: s.id === sort.id,
            }))}
            onPick={(sortBy) => onFilter({ sortBy })}
          />
          {dirty && (
            <button
              className="pill pill--reset"
              onClick={() => {
                onFilter(EMPTY_FILTERS);
                onClearLanguages();
              }}
            >
              <CloseIcon size={13} /> Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
