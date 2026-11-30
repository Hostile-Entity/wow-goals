import { useState } from "react";
import { Icon } from "./Icon";

/** Copy the current draft, not stale saved text. Manual fallback stays in this dialog. */
export function CopyNoteButton({ title, description, status, onStatus }: {
  title: string;
  description: string;
  /** The editor's latest message, shown beside the button. */
  status: string;
  onStatus(message: string): void;
}) {
  const [fallback, setFallback] = useState(false);
  const text = title + (description ? `\n${description}` : "");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFallback(false);
      onStatus("Note copied.");
    } catch {
      setFallback(true);
      onStatus("Clipboard unavailable. Select and copy the text below.");
    }
  }
  return (
    <div className="copy-note">
      <p className="meta" role="status">{status}</p>
      <button
        type="button"
        className="icon-button copy-note-button"
        aria-label="Copy text"
        title="Copy text"
        onClick={() => void copy()}
      >
        <Icon name="copy" />
      </button>
      {fallback && (
        <textarea
          aria-label="Message to copy"
          readOnly
          value={text}
          rows={3}
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  );
}
