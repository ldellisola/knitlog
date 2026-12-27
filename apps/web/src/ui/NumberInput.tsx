import { useState, type ComponentProps } from "react";

interface Props extends Omit<ComponentProps<"input">, "value" | "onChange" | "type"> {
  value: number | undefined;
  /** Not called while the text is not a number yet; undefined when it is emptied. */
  onChange: (value: number | undefined) => void;
  whole?: boolean;
  negative?: boolean;
}

/** A number field that takes a decimal comma or point, whatever the language of the device. */
export function NumberInput({ value, onChange, whole, negative, ...rest }: Props) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const pattern = (negative ? "-?" : "") + (whole ? "\\d+" : "\\d+([.,]\\d+)?");
  return (
    <input
      className="ui-input"
      type="text"
      inputMode={negative ? "text" : whole ? "numeric" : "decimal"} // numeric keyboards have no minus sign
      maxLength={7}
      autoComplete="off"
      pattern={pattern}
      title={whole ? "A whole number" : "A number"}
      {...rest}
      value={text}
      onChange={(e) => {
        const next = e.target.value.trim().replace("−", "-");
        setText(next);
        if (next === "") onChange(undefined);
        else if (new RegExp(`^(${pattern})$`).test(next)) onChange(Number(next.replace(",", ".")));
      }}
    />
  );
}
