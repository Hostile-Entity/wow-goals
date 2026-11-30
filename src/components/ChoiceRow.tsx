import { useId } from "react";

/** Every choice on one line. It works like any group of radio buttons. */
export function ChoiceRow<T extends string | number>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string; className?: string }[];
  value: T;
  onChange(value: T): void;
}) {
  const name = useId();
  return (
    <fieldset className="choice-row">
      <legend className="field-label">{label}</legend>
      <div className="choices">
        {options.map((option) => (
          <label key={option.value} className={`choice ${option.className ?? ""}`}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
