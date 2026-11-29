import { useEffect, useMemo, useState } from "react";
import { AppStateData } from "../types";
import { buildSearchResults, everythingScope, SearchScope } from "./search";

/** Search starts with the current screen. The words stay when it widens. */
export function useSearch(data: AppStateData, screen: SearchScope) {
  const [isOpen, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [everything, setEverything] = useState(false);
  const scope = everything ? everythingScope : screen;

  useEffect(() => {
    if (!isOpen) {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedQuery(query), 120);
    return () => window.clearTimeout(timer);
  }, [isOpen, query]);

  const { notes, tasks, projects, goals, routines } = data;
  const results = useMemo(
    () => buildSearchResults(scope.select({ notes, tasks, projects, goals, routines }), debouncedQuery),
    [notes, tasks, projects, goals, routines, scope, debouncedQuery],
  );
  return {
    isOpen,
    query,
    setQuery,
    results,
    scope,
    screen,
    setEverything,
    open: () => {
      setQuery("");
      setEverything(false);
      setOpen(true);
    },
    close: () => setOpen(false),
  };
}
export type Search = ReturnType<typeof useSearch>;
