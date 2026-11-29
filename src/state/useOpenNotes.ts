import { useCallback, useState } from "react";

/** Lives above the notes lists, which only keep the cards near the screen. */
export function useOpenNotes() {
  const [openNotes, setOpenNotes] = useState<ReadonlySet<string>>(new Set());
  const setNoteOpen = useCallback((id: string, open: boolean) => {
    setOpenNotes((current) => {
      if (current.has(id) === open) return current;
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  return { openNotes, setNoteOpen };
}
