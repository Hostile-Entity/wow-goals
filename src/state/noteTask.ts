/** A task title from the selected text, or from the cursor's line if nothing is selected. */
export function taskTitleFrom(text: string, start: number, end: number): string {
  const selected = text.slice(start, end).replace(/\s+/g, " ").trim();
  if (selected) return selected;
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = text.indexOf("\n", start);
  return text.slice(start ? lineStart : 0, lineEnd < 0 ? undefined : lineEnd).trim();
}
