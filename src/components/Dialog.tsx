import { ReactNode, RefObject, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

export function Dialog({
  title,
  header,
  children,
  close,
  dirty = false,
  busy = false,
  className = "",
  footer,
  initialFocus,
}: {
  title: string;
  /** Shown instead of the title, which still names the dialog. */
  header?: ReactNode;
  children: ReactNode;
  close(): void;
  dirty?: boolean;
  busy?: boolean;
  className?: string;
  footer?: ReactNode;
  /** The field to start typing in. Otherwise, focus starts on Close. */
  initialFocus?: RefObject<HTMLInputElement | HTMLTextAreaElement>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const closeRef = useRef(() => {});
  closeRef.current = () => {
    if (!busy && (!dirty || window.confirm("Discard your unsaved edits?")))
      close();
  };
  useEffect(() => {
    const viewport = window.visualViewport;
    const updateViewport = () => {
      const dialog = ref.current;
      if (!dialog) return;
      dialog.style.setProperty("--dialog-height", `${viewport?.height ?? window.innerHeight}px`);
      dialog.style.setProperty("--dialog-top", `${viewport?.offsetTop ?? 0}px`);
      if (dialog.matches(".entity-editor, .entity-detail") && dialog.contains(document.activeElement)) {
        requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.scrollIntoView({ block: "nearest" }));
      }
    };
    updateViewport();
    viewport?.addEventListener("resize", updateViewport);
    viewport?.addEventListener("scroll", updateViewport);
    window.addEventListener("resize", updateViewport);
    return () => {
      viewport?.removeEventListener("resize", updateViewport);
      viewport?.removeEventListener("scroll", updateViewport);
      window.removeEventListener("resize", updateViewport);
    };
  }, []);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    // React's autoFocus runs before the dialog opens, and opening it moves focus.
    const field = initialFocus?.current;
    if (field) {
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    } else {
      // Never a field, which would open the phone keyboard.
      closeButtonRef.current?.focus();
    }
    return () => {
      ref.current?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || busy) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  return createPortal(
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-labelledby={titleId}
      aria-busy={busy}
      data-dirty={dirty}
      onKeyDown={(event) => {
        if (event.key !== "Tab" || event.defaultPrevented ||
            (event.target as HTMLElement).closest("dialog") !== event.currentTarget) return;
        const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          "button, input, select, textarea, a[href], summary, [tabindex], [contenteditable=true]",
        )).filter(element => element.tabIndex >= 0 && !element.matches(":disabled") && element.getClientRects().length > 0);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }}
      onClick={(event) => {
        if (event.target !== ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          closeRef.current();
      }}
    >
      <div className="card-top">
        <h3 id={titleId} className={header ? "visually-hidden" : undefined}>{title}</h3>
        {header}
        <button
          ref={closeButtonRef}
          type="button"
          className="icon-button dialog-close"
          aria-label="Close"
          disabled={busy}
          onClick={() => closeRef.current()}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-footer">{footer}</footer>}
    </dialog>,
    document.body,
  );
}
