import { CSSProperties, ReactNode, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * Measure rendered height, so wrapping and Markdown count, but titles do not.
 * Lists that unmount their cards pass expanded to remember which ones are open.
 */
export function ExpandableDescription({
  children,
  className,
  previewLines = 5,
  expanded: savedExpanded,
  onExpandedChange,
}: {
  children: ReactNode;
  className: string;
  previewLines?: number;
  expanded?: boolean;
  onExpandedChange?(expanded: boolean): void;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [localExpanded, setLocalExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const expanded = savedExpanded ?? localExpanded;
  const setExpanded = onExpandedChange ?? setLocalExpanded;

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    // Measuring never closes a note: its Markdown may still be loading.
    const measure = () => {
      const lineHeight = Number.parseFloat(getComputedStyle(content).lineHeight);
      setOverflows(content.scrollHeight > lineHeight * previewLines + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [children, previewLines]);

  function toggle() {
    if (!expanded) {
      setExpanded(true);
      return;
    }
    // After closing a long note, stay on it instead of whatever moves up.
    flushSync(() => setExpanded(false));
    const root = rootRef.current;
    (root?.closest(".item-card") ?? root)?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  return (
    <div
      ref={rootRef}
      className={`${className} expandable-description${overflows ? " has-toggle" : ""}`}
      style={{ "--preview-lines": previewLines } as CSSProperties}
    >
      <div
        id={id}
        className={`description-viewport${expanded ? " is-expanded" : ""}`}
        // Hidden links must not receive keyboard focus while collapsed.
        onFocusCapture={() => { if (overflows) setExpanded(true); }}
      >
        <div ref={contentRef} className="description-content">{children}</div>
      </div>
      {overflows && (
        <button
          type="button"
          className={`description-toggle${expanded ? " is-floating" : ""}`}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={toggle}
        >
          <span>
            {expanded ? "Show less" : "Show more"}
            {" "}<span aria-hidden="true">{expanded ? "↑" : "↓"}</span>
          </span>
        </button>
      )}
    </div>
  );
}
