import { RefObject, useLayoutEffect } from "react";

/** Wraps long titles, but a title is still one line of text. */
export function TitleField({ fieldRef, form, value, placeholder, disabled, onChange, onFocus }: {
  fieldRef: RefObject<HTMLTextAreaElement>;
  form: string;
  value: string;
  placeholder?: string;
  disabled: boolean;
  onChange(value: string): void;
  onFocus?(): void;
}) {
  useLayoutEffect(() => {
    const field = fieldRef.current;
    // CSS grows the field where it can. See .title-field.
    if (!field || CSS.supports("field-sizing", "content")) return;
    const fit = () => {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
    };
    fit();
    // Also runs when the dialog first opens, and when the width changes.
    const observer = new ResizeObserver(fit);
    observer.observe(field);
    return () => observer.disconnect();
  }, [fieldRef, value]);

  return (
    <textarea
      ref={fieldRef}
      className="title-field"
      aria-label="Title"
      form={form}
      rows={1}
      required
      autoComplete="off"
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      onFocus={onFocus}
      onChange={(event) => onChange(event.target.value.replace(/\s*[\r\n]+\s*/g, " "))}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
