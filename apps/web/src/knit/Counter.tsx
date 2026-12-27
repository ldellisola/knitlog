import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ResolvedStep, StepProgress } from "@knitlog/core";
import { capital, rowWord } from "../screens/words.ts";
import { stitch } from "../ui/StitchBand.tsx";
import { Sheet } from "./Sheet.tsx";
import { hasRows, isWorkedOut, signedStitches } from "./steps.ts";

interface Props {
  step: ResolvedStep;
  at: StepProgress;
  /** What to do besides the pattern on this row, for screen readers. */
  extra?: string;
  onChange: (change: StepProgress) => void;
  onDone: () => void;
}

const buzz = (last: boolean) => navigator.vibrate?.(last ? [40, 60, 40] : 25);

const SETTLE = 500;

/** The bar at the bottom of the current step: where you are, and the one thing to press next. */
export function Counter({ step, at, extra, onChange, onDone }: Props) {
  const [setting, setSetting] = useState(false);
  const byRow = hasRows(step);
  const finished = isWorkedOut(step, at);
  const done = useRef<HTMLButtonElement>(null);
  const rowDone = useRef<HTMLButtonElement>(null);
  const keepFocus = useRef(false);

  // The main button changes when the step does, or after its last row. The second tap of a double tap is not meant for the new one.
  const changedAt = useRef(0);
  useLayoutEffect(() => {
    changedAt.current = performance.now();
    if (finished && keepFocus.current) done.current?.focus({ preventScroll: true });
  }, [finished]);
  const settled = (act: () => void) => () => {
    if (performance.now() - changedAt.current > SETTLE) act();
  };

  if (!byRow && !step.repeat)
    return (
      <Bar>
        <button type="button" className="kn-main-btn" onClick={settled(onDone)}>
          Step done
        </button>
      </Bar>
    );

  const value = (byRow ? at.row : at.count) ?? 0;
  const total = byRow ? step.rows : step.repeat!.times;
  const word = byRow ? rowWord(step) : "repeat";
  const set = (n: number) => onChange(byRow ? { row: n } : { count: n });
  const advance = () => {
    keepFocus.current = document.activeElement === rowDone.current;
    buzz(value + 1 === total);
    set(value + 1);
  };
  const missed = byRow && step.repeat ? step.repeat.times - (at.count ?? 0) : 0;

  return (
    <Bar>
      <div className="kn-count">
        <div role="status">
          <p>
            {finished ? (
              `All ${total} ${word}s done`
            ) : (
              <>
                {capital(word)} <strong>{value + 1}</strong>
                {total !== undefined && ` of ${total}`}
              </>
            )}
          </p>
          {extra && <p className="ui-hidden">{extra}</p>}
        </div>
        {!finished && (
          <button type="button" className="kn-set" onClick={onDone}>
            Step done
          </button>
        )}
        <button type="button" className="kn-set" aria-label={`Set ${word}`} onClick={() => setSetting(true)}>
          Set
        </button>
      </div>
      {!byRow && step.repeat!.change !== 0 && <p className="kn-bar-note">{signedStitches(step.repeat!.change)} each time</p>}
      {total !== undefined && <StitchRow done={value} total={total} />}
      {finished && missed > 0 && <p className="kn-bar-note">{missed} of {step.repeat!.times} repeats are not counted yet.</p>}
      {/* Above the usual place, so that one tap too many on the last row does not end the step. */}
      {finished && (
        <button type="button" className="kn-main-btn" ref={done} onClick={settled(onDone)}>
          Step done
        </button>
      )}
      <div className="kn-bar-actions">
        <button type="button" className="kn-undo" disabled={value === 0} onClick={() => set(value - 1)} aria-label={`Undo ${word}`}>
          Undo
        </button>
        {!finished && (
          <button type="button" className="kn-main-btn" ref={rowDone} onClick={settled(advance)}>
            {capital(word)} done
          </button>
        )}
      </div>
      {setting && (
        <SetCount
          word={word}
          value={finished ? total! : value + 1}
          max={total}
          onSet={(n) => {
            set(n - 1);
            setSetting(false);
          }}
          onClose={() => setSetting(false)}
        />
      )}
    </Bar>
  );
}

export const Bar = ({ children }: { children: ReactNode }) => (
  <div className="kn-bar">
    <div className="kn-bar-inner">{children}</div>
  </div>
);

function SetCount({ word, value, max, onSet, onClose }: { word: string; value: number; max?: number; onSet: (n: number) => void; onClose: () => void }) {
  const [text, setText] = useState(String(value));
  const input = useRef<HTMLInputElement>(null);
  // Runs after the sheet has opened and put the focus on its first button.
  useEffect(() => input.current!.select(), []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSet(Number(text));
  };
  return (
    <Sheet title={`Set ${word}`} onClose={onClose}>
      <form className="kn-set-form" onSubmit={submit}>
        <label className="ui-field">
          <span className="ui-label">
            Which {word} are you knitting now?{max !== undefined && ` (1 to ${max})`}
          </span>
          <input
            ref={input}
            className="ui-input"
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button type="submit" className="ui-btn ui-btn-primary">
          Set {word}
        </button>
      </form>
    </Sheet>
  );
}

/** The counter for something that happens now and then while the rows go on. */
export function RepeatCounter({ step, at, onChange }: Omit<Props, "onDone">) {
  const { times, change } = step.repeat!;
  const value = at.count ?? 0;
  const finished = value >= times;
  return (
    <section className="kn-repeat" aria-label="Repeats">
      <p className="kn-repeat-count" role="status">
        {finished ? `All ${times} repeats done` : `Repeat ${value + 1} of ${times}`}
        {change !== 0 && <span>{signedStitches(change)} each time</span>}
      </p>
      <div className="ui-actions">
        <button type="button" className="ui-btn" disabled={value === 0} onClick={() => onChange({ count: value - 1 })} aria-label="Undo repeat">
          Undo
        </button>
        <button
          type="button"
          className="ui-btn"
          disabled={finished}
          onClick={() => {
            buzz(value + 1 === times);
            onChange({ count: value + 1 });
          }}
        >
          Repeat done
        </button>
      </div>
    </section>
  );
}

const SLOTS = 40;

/** One row of knit stitches that fills up as the step gets on. */
function StitchRow({ done, total }: { done: number; total: number }) {
  const filled = done === 0 ? 0 : Math.max(1, Math.floor((done / total) * SLOTS));
  const path = (from: number, to: number) => {
    let d = "";
    for (let i = from; i < to; i++) d += stitch(i, 0);
    return d;
  };
  return (
    <svg className="kn-stitch-row" viewBox={`0 0 ${SLOTS * 10} 10`} aria-hidden="true">
      <path className="ui-stitch-done" d={path(0, filled)} />
      <path className="ui-stitch-todo" d={path(filled, SLOTS)} />
    </svg>
  );
}
