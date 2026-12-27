import { useEffect, useRef } from "react";
import { listSteps, type ResolvedPattern, type StepRef } from "@knitlog/core";
import { copyName, rowWord } from "../screens/words.ts";
import { Sheet } from "./Sheet.tsx";
import type { Progress } from "./steps.ts";

interface Props {
  pattern: ResolvedPattern;
  progress: Progress;
  current?: string;
  onOpen: (key: string) => void;
  onDone: (key: string, done: boolean) => void;
  onClose: () => void;
}

export function StepList({ pattern, progress, current, onOpen, onDone, onClose }: Props) {
  const steps = listSteps(pattern);
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    here.current?.scrollIntoView?.({ block: "center" });
  }, []);

  const status = ({ key, step }: StepRef): string => {
    const { done, row, count } = progress[key] ?? {};
    const notes = [];
    if (key === current) notes.push("Current");
    if (!done && row) notes.push(`${row}${step.rows ? ` of ${step.rows}` : ""} ${rowWord(step)}s done`);
    if (!done && count && step.repeat) notes.push(`${count} of ${step.repeat.times} repeats done`);
    return notes.join(", ");
  };

  return (
    <Sheet title="All steps" onClose={onClose}>
      {pattern.parts.flatMap((part) =>
        Array.from({ length: part.make }, (_, i) => i + 1).map((copy) => {
          const own = steps.filter((s) => s.part === part.id && s.copy === copy);
          const name = copyName(part, copy);
          return (
            <section className="kn-list-part" key={`${part.id}#${copy}`} aria-label={name}>
              <h3>
                {name}
                <span>
                  {own.filter((s) => progress[s.key]?.done).length} of {own.length} done
                </span>
              </h3>
              {copy === 1 && part.notes && <p className="kn-quiet">{part.notes}</p>}
              <ol>
                {own.map((ref) => (
                  <li key={ref.key} ref={ref.key === current ? here : undefined} className={ref.key === current ? "kn-list-now" : undefined}>
                    <label className="kn-check">
                      <input
                        type="checkbox"
                        checked={progress[ref.key]?.done ?? false}
                        onChange={(e) => onDone(ref.key, e.target.checked)}
                        aria-label={`Done: ${name}, ${ref.step.text}`}
                      />
                    </label>
                    <button type="button" onClick={() => onOpen(ref.key)} aria-current={ref.key === current ? "step" : undefined}>
                      <span className="kn-list-text">{ref.step.text}</span>
                      {status(ref) && <span className="kn-list-status">{status(ref)}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          );
        }),
      )}
    </Sheet>
  );
}
