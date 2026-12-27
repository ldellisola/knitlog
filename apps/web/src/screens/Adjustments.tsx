import { Fragment, useId, useState } from "react";
import { resolvePattern, type Override, type Pattern } from "@knitlog/core";
import { NumberInput } from "../ui/NumberInput.tsx";
import { adjustables, findOverride, setOverride, type Adjustable, type Place } from "./adjustments.ts";

interface Props {
  pattern: Pattern;
  size: string;
  overrides: Override[];
  onChange: (overrides: Override[]) => void;
}

const placeKey = ({ part, step }: Place) => `${part}/${step}`;

export function Adjustments({ pattern, size, overrides, onChange }: Props) {
  const [part, setPart] = useState(pattern.parts[0]!.id);
  const [step, setStep] = useState("");
  // A step stays open while its last adjustment is emptied, because a new number may follow.
  const [places, setPlaces] = useState<Place[]>(() =>
    overrides.filter((o, i) => overrides.findIndex((p) => placeKey(p) === placeKey(o)) === i).map(({ part, step }) => ({ part, step })),
  );
  const partId = useId();
  const stepId = useId();

  const resolved = resolvePattern(pattern, size, overrides);
  const steps = resolved.parts.find((p) => p.id === part)!.steps;

  return (
    <>
      {places.map((place) => (
        <AdjustedStep key={placeKey(place)} place={place} pattern={pattern} size={size} overrides={overrides} onChange={onChange} />
      ))}
      <div className="sc-pick-step">
        <h3>{places.length ? "Adjust another step" : "Pick a step to adjust"}</h3>
        <div className="ui-field">
          <label className="ui-label" htmlFor={partId}>
            Part
          </label>
          <select
            id={partId}
            className="ui-input"
            value={part}
            onChange={(e) => {
              setPart(e.target.value);
              setStep("");
            }}
          >
            {resolved.parts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="ui-field">
          <label className="ui-label" htmlFor={stepId}>
            Step
          </label>
          <select id={stepId} className="ui-input" value={step} onChange={(e) => setStep(e.target.value)}>
            <option value="">Choose a step</option>
            {steps.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.text}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="ui-btn"
          disabled={!step}
          onClick={() => {
            if (!places.some((p) => placeKey(p) === placeKey({ part, step }))) setPlaces([...places, { part, step }]);
            setStep("");
          }}
        >
          Adjust this step
        </button>
      </div>
    </>
  );
}

function AdjustedStep({ place, pattern, size, overrides, onChange }: Props & { place: Place }) {
  const part = pattern.parts.find((p) => p.id === place.part);
  const step = part?.steps.find((s) => s.id === place.step);
  const items = step ? adjustables(step, pattern.sizes.indexOf(size)) : [];
  const text = resolvePattern(pattern, size, overrides)
    .parts.find((p) => p.id === place.part)
    ?.steps.find((s) => s.id === place.step)?.text;
  const mine = overrides.filter((o) => placeKey(o) === placeKey(place));
  // For example new words for the step, from an imported project.
  const others = mine.filter((o) => !items.some((i) => i.fields.includes(o.field)));

  return (
    <fieldset className="sc-adjusted">
      <legend>{part ? part.name : place.part}</legend>
      <p className="sc-adjusted-text">{text ?? `The step "${place.step}" is not part of this size.`}</p>
      {items.length === 0 && others.length === 0 && <p className="ui-hint">This step has no numbers to change.</p>}
      {items.map((item, i) => (
        <Fragment key={item.fields[0]}>
          {/* The first number of each shaping. */}
          {item.about && item.fields[0]!.split(".")[1] !== items[i - 1]?.fields[0]!.split(".")[1] && <h4 className="sc-shaping-name">{item.about}</h4>}
          <AdjustedNumber
            item={item}
            override={findOverride(overrides, place, item)}
            onSet={(value, reason) => onChange(setOverride(overrides, place, item, value, reason))}
          />
        </Fragment>
      ))}
      {others.map((o) => (
        <div key={o.field} className="sc-other-override">
          <p>
            {o.field === "text" ? "The words of this step are your own" : `${o.field}: ${o.value}`}
            {o.reason && <span className="ui-hint"> ({o.reason})</span>}
          </p>
          <button type="button" className="ui-btn ui-btn-quiet" onClick={() => onChange(overrides.filter((x) => x !== o))}>
            Remove
          </button>
        </div>
      ))}
    </fieldset>
  );
}

function AdjustedNumber({ item, override, onSet }: { item: Adjustable; override?: Override; onSet: (value: number | undefined, reason?: string) => void }) {
  const id = useId();
  const [resets, setResets] = useState(0);
  const value = typeof override?.value === "number" ? override.value : undefined;
  const unit = item.unit ? ` ${item.unit}` : "";
  return (
    <div className="sc-number" data-changed={value !== undefined || undefined}>
      <div className="ui-field">
        <label className="ui-label" htmlFor={id}>
          {item.label}
          {item.unit && ` (${item.unit})`}
        </label>
        <NumberInput
          key={resets}
          id={id}
          whole={item.whole}
          negative={item.value < 0 || item.label.includes("added or removed")}
          value={value}
          placeholder={String(item.value)}
          aria-label={item.about && `${item.about}: ${item.label}`}
          aria-describedby={`${id}-hint`}
          onChange={(v) => onSet(v, override?.reason)}
        />
        <span id={`${id}-hint`} className="ui-hint">
          Pattern: {item.value}
          {unit}
          {value !== undefined && `. Yours: ${value}${unit}`}
        </span>
      </div>
      {value !== undefined && (
        <>
          <div className="ui-field">
            <label className="ui-label" htmlFor={`${id}-reason`}>
              Reason <span className="ui-hint">(optional)</span>
            </label>
            <input id={`${id}-reason`} className="ui-input" value={override?.reason ?? ""} onChange={(e) => onSet(value, e.target.value)} />
          </div>
          <button
            type="button"
            className="ui-btn ui-btn-quiet"
            aria-label={`Remove your change to: ${item.about ? `${item.about}, ` : ""}${item.label}`}
            onClick={() => {
              onSet(undefined);
              setResets(resets + 1);
            }}
          >
            Remove
          </button>
        </>
      )}
    </div>
  );
}
