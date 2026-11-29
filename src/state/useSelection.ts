import { useMemo, useState } from "react";

/** Select several items from a list. Items that leave the list are no longer selected. */
export function useSelection(available: readonly { id: string }[]) {
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const selected = useMemo(
    () => new Set(available.filter(({ id }) => chosen?.has(id)).map(({ id }) => id)),
    [available, chosen],
  );
  return {
    active: chosen !== null,
    selected: selected as ReadonlySet<string>,
    start: () => setChosen(new Set()),
    stop: () => setChosen(null),
    toggle: (id: string) => {
      const next = new Set(selected);
      if (!next.delete(id)) next.add(id);
      setChosen(next);
    },
  };
}
export type Selection = ReturnType<typeof useSelection>;
