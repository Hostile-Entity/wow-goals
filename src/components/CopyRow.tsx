import { useState } from "react";
import { Icon } from "./Icon";

/** The last line of a .text-box. Copy the current draft, not stale saved text. Manual fallback stays in this dialog. */
export function CopyRow({ text, status, onStatus }: {
  text: string;
  /** The editor's latest message, shown beside the button. */
  status: string;
  onStatus(message: string): void;
}) {
  const [fallback, setFallback] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFallback(false);
      onStatus("Copied.");
    } catch {
      setFallback(true);
      onStatus("Clipboard unavailable. Select and copy the text below.");
    }
  }
  return (
    <div className="copy-row">
      <p className="meta" role="status">{status}</p>
      <button
        type="button"
        className="icon-button"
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

/** The text of a whole item: its title, then its description. */
export const itemText = (title: string, description: string) =>
  title + (description ? `\n${description}` : "");
