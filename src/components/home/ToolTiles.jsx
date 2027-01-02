import { MOODS } from "../../utils/browse";
import {
  BookmarkIcon,
  CalendarIcon,
  DiceIcon,
  MoonIcon,
  SlidersIcon,
  TrophyIcon,
} from "../Icons";

/** One-tap ways into the catalogue, all built on the existing filters. */
export default function ToolTiles({
  tonight,
  onSurprise,
  onSelect,
  onFilter,
  onLibrary,
  onPersonalize,
}) {
  const tiles = [
    {
      label: "Surprise me",
      sub: "Roll the dice",
      Icon: DiceIcon,
      onClick: onSurprise,
    },
    tonight && {
      label: "Tonight's pick",
      sub: tonight.title || tonight.name,
      Icon: MoonIcon,
      onClick: () => onSelect(tonight),
    },
    {
      label: "Top rated",
      sub: "All-time greats",
      Icon: TrophyIcon,
      onClick: () => onFilter({ sortBy: "vote_average.desc" }),
    },
    {
      label: "Fresh releases",
      sub: "Newest first",
      Icon: CalendarIcon,
      onClick: () => onFilter({ sortBy: "primary_release_date.desc" }),
    },
    {
      label: "Library",
      sub: "History and saves",
      Icon: BookmarkIcon,
      onClick: onLibrary,
    },
    {
      label: "Make it yours",
      sub: "Themes and rows",
      Icon: SlidersIcon,
      onClick: onPersonalize,
    },
  ].filter(Boolean);

  return (
    <div className="tools">
      <div className="tool-row">
        {tiles.map(({ label, sub, Icon, onClick }) => (
          <button key={label} className="tool-tile" onClick={onClick}>
            <span className="tool-icon">
              <Icon size={22} />
            </span>
            <span className="tool-text">
              <b>{label}</b>
              <small>{sub}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="mood-row" role="group" aria-label="Browse by mood">
        {MOODS.map((m) => (
          <button
            key={m.genreId}
            className="mood-tile"
            style={{
              backgroundImage: `linear-gradient(135deg, hsla(${m.hue}, 62%, 52%, 0.34), hsla(${m.hue}, 50%, 30%, 0.1))`,
            }}
            onClick={() => onFilter({ genreId: m.genreId })}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}
