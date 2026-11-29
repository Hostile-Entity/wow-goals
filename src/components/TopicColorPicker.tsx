import { useId } from "react";
import { topicColors } from "../state/topicColors";
import { TopicColor } from "../types";

export function TopicColorPicker({ value, onChange }: {
  value: TopicColor;
  onChange(color: TopicColor): void;
}) {
  const name = useId();
  return (
    <fieldset className="topic-colors">
      {/* The name means the choice doesn't rely on seeing the color. */}
      <legend>Color: {value}</legend>
      <div className="topic-swatches">
        {topicColors.map((color) => (
          <input
            key={color}
            type="radio"
            className={`topic-swatch topic-tone-${color}`}
            name={name}
            aria-label={color}
            title={color}
            checked={color === value}
            onChange={() => onChange(color)}
          />
        ))}
      </div>
    </fieldset>
  );
}
