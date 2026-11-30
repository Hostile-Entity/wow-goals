import { useState } from "react";
import { AppData } from "../state/useAppData";
import { Selection } from "../state/useSelection";
import { Topic } from "../types";
import { AddToTopicDialog } from "./AddToTopicDialog";

/** Select notes, then add them all to one topic. */
export function SelectionBar({ app, recent, selection, available }: {
  app: Pick<AppData, "topics" | "addNotesToTopic" | "busy">;
  recent?: Topic[];
  selection: Selection;
  available: boolean;
}) {
  const [choosing, setChoosing] = useState(false);
  const count = selection.selected.size;
  if (!selection.active)
    return available ? (
      <button className="filter-btn" aria-label="Select notes" onClick={selection.start}>Select</button>
    ) : null;
  return (
    <div className="selection-bar">
      <span className="meta" role="status">{count} selected</span>
      <button className="filter-btn" disabled={!count} onClick={() => setChoosing(true)}>
        Add to topic
      </button>
      <button className="filter-btn" onClick={selection.stop}>Cancel</button>
      {choosing && (
        <AddToTopicDialog
          app={app}
          recent={recent}
          noteIds={[...selection.selected]}
          close={() => setChoosing(false)}
          onAdded={() => {
            setChoosing(false);
            selection.stop();
          }}
        />
      )}
    </div>
  );
}
