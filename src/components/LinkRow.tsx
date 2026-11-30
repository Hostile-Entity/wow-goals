import { Icon } from "./Icon";

/** Opens a linked item. */
export function LinkRow({ title, detail, onOpen }: {
  title: string;
  detail: string;
  onOpen(): void;
}) {
  return (
    <button type="button" className="link-row" onClick={onOpen}>
      <span className="link-row-title">{title}</span>{" "}
      <span className="meta">{detail}</span>
      <Icon name="right" />
    </button>
  );
}
