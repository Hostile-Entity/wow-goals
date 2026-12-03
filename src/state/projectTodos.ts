/** Keep the existing newline-based checklist. Source indices include blank lines. */
export function projectTodos(description: string) {
  return description.split("\n").flatMap((line, sourceIndex) => {
    const text = line.trim();
    return text
      ? [
          {
            sourceIndex,
            checked: /^\[x\]\s+/i.test(text),
            text: text.replace(/^\[(?:x| )\]\s+/i, ""),
          },
        ]
      : [];
  });
}
export function changeTodo(
  description: string,
  sourceIndex: number,
  patch: { checked?: boolean; text?: string },
): string {
  const rows = description.split("\n");
  const todo = projectTodos(description).find(
    (item) => item.sourceIndex === sourceIndex,
  );
  if (!todo)
    throw new Error(
      "This TODO changed. Close and reopen the project before trying again.",
    );
  const text = (patch.text ?? todo.text).trim();
  if (!text || /[\r\n]/.test(text))
    throw new Error("A TODO must contain one non-empty line.");
  rows[sourceIndex] =
    `[${(patch.checked ?? todo.checked) ? "x" : " "}] ${text}`;
  return rows.join("\n");
}
/** Removes the TODO's line. Other lines, including blank ones, stay as they are. */
export function removeTodo(description: string, sourceIndex: number): string {
  if (!projectTodos(description).some((item) => item.sourceIndex === sourceIndex))
    throw new Error(
      "This TODO changed. Close and reopen the project before trying again.",
    );
  const rows = description.split("\n");
  rows.splice(sourceIndex, 1);
  return rows.join("\n");
}
/** Puts a removed line back where it was, or at the end if the list got shorter. */
export function restoreTodo(description: string, sourceIndex: number, line: string): string {
  const rows = description ? description.split("\n") : [];
  rows.splice(Math.min(sourceIndex, rows.length), 0, line);
  return rows.join("\n");
}
