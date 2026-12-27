import { useId } from "react";
import type { Pattern, Project, Yarn } from "@knitlog/core";
import { NumberInput } from "../ui/NumberInput.tsx";
import { ballsNeeded, count, forSize, yarnWeight } from "./words.ts";

type MyYarn = NonNullable<Project["yarns"]>[number];

export function YarnFields({ yarn, pattern, size, value, onChange }: { yarn: Yarn; pattern: Pattern; size: string; value: MyYarn; onChange: (yarn: MyYarn) => void }) {
  const id = useId();
  const set = (change: Partial<MyYarn>) => onChange({ ...value, ...change });
  const metres = forSize(yarn.metres, pattern, size);
  const needed = ballsNeeded(metres, value.metresPerBall);
  const short = needed !== undefined && value.balls !== undefined ? needed - value.balls : 0;

  const text = (key: "brand" | "name" | "shade" | "dyeLot", label: string) => (
    <div className="ui-field">
      <label className="ui-label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <input id={`${id}-${key}`} className="ui-input" autoComplete="off" value={value[key] ?? ""} onChange={(e) => set({ [key]: e.target.value })} />
    </div>
  );
  const number = (key: "metresPerBall" | "gramsPerBall" | "balls", label: string) => (
    <div className="ui-field">
      <label className="ui-label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <NumberInput id={`${id}-${key}`} value={value[key]} onChange={(n) => set({ [key]: n })} />
    </div>
  );

  return (
    <fieldset className="sc-yarn">
      <legend>
        <span className="ui-swatch" style={{ background: yarn.colour.hex }} aria-hidden="true" />
        {yarn.colour.name}
      </legend>
      <p className="ui-hint">
        The pattern asks for {yarnWeight(yarn.weight)} weight
        {metres !== undefined && `, about ${metres} m`}.
      </p>
      <div className="sc-fields">
        {text("brand", "Brand")}
        {text("name", "Yarn")}
        {text("shade", "Shade")}
        {text("dyeLot", "Dye lot")}
        <div className="ui-field sc-colour">
          <label className="ui-label" htmlFor={`${id}-hex`}>
            Real colour
          </label>
          <div>
            <input id={`${id}-hex`} type="color" value={value.hex ?? yarn.colour.hex} onChange={(e) => set({ hex: e.target.value })} />
            {value.hex ? (
              <button type="button" className="ui-btn ui-btn-quiet" onClick={() => set({ hex: undefined })}>
                Use the pattern's
              </button>
            ) : (
              <span className="ui-hint">Same as the pattern</span>
            )}
          </div>
        </div>
      </div>
      <div className="sc-fields sc-fields-three">
        {number("metresPerBall", "Metres per ball")}
        {number("gramsPerBall", "Grams per ball")}
        {number("balls", "Balls you have")}
      </div>
      {needed !== undefined && (
        <p className="sc-balls" role="status">
          You need about <strong>{count(needed, "ball")}</strong> for size {size}
          {short > 0 && `, so you are ${count(short, "ball")} short`}.
        </p>
      )}
    </fieldset>
  );
}
