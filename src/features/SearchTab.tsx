import { RefObject } from "react";
import { EntityType } from "../types";
import { AppData } from "../state/useAppData";
import { SearchResultItem, searchWords } from "../state/search";
import { Search } from "../state/useSearch";
import { useSelection } from "../state/useSelection";
import { Icon } from "../components/Icon";
import { Screen } from "../components/Screen";
import { SelectionBar } from "../components/SelectionBar";

interface SearchTabProps {
  app: AppData;
  search: Search;
  inputRef: RefObject<HTMLInputElement>;
  onSelect(result: SearchResultItem): void;
}

const typeLabel: Record<EntityType, string> = {
  note: "Note",
  task: "Task",
  project: "Project",
  goal: "Goal",
};

function HighlightedText({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  // Try longer words first, so "notebook" is not highlighted only as "note".
  const pattern = [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return (
    <>
      {text.split(new RegExp(`(${pattern})`, "gi")).map((part, index) =>
        index % 2 ? <mark key={index}>{part}</mark> : part)}
    </>
  );
}

function buildSnippet(text: string, words: string[], radius = 54): string {
  const compact = text.replace(/\s+/g, " ").trim();
  const lower = compact.toLowerCase();
  const [first] = words
    .map((word) => ({ word, index: lower.indexOf(word) }))
    .filter(({ index }) => index >= 0)
    .sort((a, b) => a.index - b.index);
  if (!first)
    return compact.length > radius * 2 ? `${compact.slice(0, radius * 2).trimEnd()}...` : compact;

  const start = Math.max(0, first.index - radius);
  const end = Math.min(compact.length, first.index + first.word.length + radius);
  const prefix = start > 0 ? "..." : "";
  const suffix = end < compact.length ? "..." : "";
  return `${prefix}${compact.slice(start, end).trim()}${suffix}`;
}

export function SearchTab({ app, search, inputRef, onSelect }: SearchTabProps) {
  const { query, results, scope, screen } = search;
  const words = searchWords(query);
  const noteResults = results.filter((result) => result.type === "note");
  // Notes stay selected while searching for more to add.
  const selection = useSelection(app.state.notes);

  function content(result: SearchResultItem) {
    return (
      <>
        <span className="tags search-result-type">{typeLabel[result.type]}</span>
        <span className="title search-result-title">
          <HighlightedText text={result.title} words={words} />
        </span>
        {result.description && (
          <span className="search-result-description">
            <HighlightedText text={buildSnippet(result.description, words)} words={words} />
          </span>
        )}
      </>
    );
  }

  return (
    <>
      <header className="topbar search-topbar">
        <button className="search-back-btn" onClick={search.close} aria-label="Back from search">
          <Icon name="left" />Back
        </button>
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => search.setQuery(e.target.value)}
          placeholder={`Search ${scope.label}`}
          aria-label={`Search ${scope.label}`}
        />
      </header>

      <Screen toolbar={
        <div className="section-head search-tools">
          {!screen.everything && (
            <button
              className="filter-btn"
              onClick={() => {
                search.setEverything(!scope.everything);
                inputRef.current?.focus();
              }}
            >
              {scope.everything ? `Search ${screen.label} only` : "Search everything"}
            </button>
          )}
          <SelectionBar app={app} selection={selection} available={noteResults.length > 0} />
        </div>
      }>
        {words.length > 0 && (
          <div className="cards search-results">
            {selection.active
              ? noteResults.map((result) => (
                <label key={result.id} className="card search-result-card search-result-select">
                  <input
                    type="checkbox"
                    checked={selection.selected.has(result.id)}
                    onChange={() => selection.toggle(result.id)}
                    aria-label={`Select ${result.title}`}
                  />
                  <span className="search-result-text">{content(result)}</span>
                </label>
              ))
              : results.map((result) => (
                <button
                  key={`${result.type}-${result.id}`}
                  type="button"
                  className="card search-result-card"
                  onClick={() => onSelect(result)}
                >
                  {content(result)}
                </button>
              ))}
            {results.length === 0 && <div className="meta">No matches found.</div>}
          </div>
        )}
      </Screen>
    </>
  );
}
