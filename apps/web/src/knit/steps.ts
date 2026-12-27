// Counters, wording and the state of the knitting screen that is not in packages/core.
import { listSteps, nextStep, type Override, type ResolvedPattern, type ResolvedStep, type StepProgress, type StepRef } from "@knitlog/core";
import { count } from "../screens/words.ts";

export type Progress = Record<string, StepProgress>;

export const stitches = (n: number): string => count(n, "st");
export const signedStitches = (n: number): string => `${n < 0 ? "−" : "+"}${stitches(Math.abs(n))}`;

export const hasRows = (step: ResolvedStep): boolean =>
  step.rows !== undefined || step.length !== undefined || step.work.length > 0 || step.shaping.length > 0;

/** Every counted row or repeat is finished, so the step can be too. Never true for a step worked to a length. */
export function isWorkedOut(step: ResolvedStep, { row = 0, count = 0 }: StepProgress): boolean {
  if (hasRows(step)) return step.rows !== undefined && row >= step.rows;
  return !step.repeat || count >= step.repeat.times;
}

/** The step being knitted: the one chosen by hand while it is not done, else the first that is not done. */
export function currentStep(pattern: ResolvedPattern, progress: Progress, chosen: string | null): StepRef | undefined {
  const picked = listSteps(pattern).find((s) => s.key === chosen);
  return picked && !progress[picked.key]?.done ? picked : nextStep(pattern, progress);
}

/** The step to choose after finishing one that was chosen by hand: the following one that is not done. */
export function stepAfter(pattern: ResolvedPattern, progress: Progress, key: string): string | undefined {
  const steps = listSteps(pattern);
  const at = steps.findIndex((s) => s.key === key);
  return steps.slice(at + 1).find((s) => !progress[s.key]?.done)?.key;
}

function describeOverride({ field, value }: Override): string {
  const [head, name = "", key] = field.split(".");
  const n = Number(value);
  if (head === "text") return "different instructions";
  if (head === "values") return `${name}: ${value}`;
  if (head === "length") return `${value} cm`;
  if (head === "rows") return count(n, "row");
  if (head === "stitchCount") return `${stitches(n)} after this step`;
  if (head === "change") return signedStitches(n);
  const field2 = head === "shaping" ? key : name;
  const what = head === "shaping" ? "shaping " : "";
  if (field2 === "times") return `${what}${count(n, "time")}`;
  if (field2 === "every") return `${what}every ${count(n, "row")}`;
  if (field2 === "start") return `${what}from row ${n}`;
  return `${what}${signedStitches(n)} each time`;
}

/** The user's changes to a step, in words. A value that only repeats another change in the text is left out. */
export function describeOverrides(overrides: Override[] = [], ref: StepRef): string[] {
  const here = overrides.filter((o) => o.part === ref.part && o.step === ref.step.id);
  return here
    .filter((o) => !o.field.startsWith("values.") || o.reason || !here.some((other) => !other.field.startsWith("values.") && other.value === o.value))
    .map((o) => describeOverride(o) + (o.reason ? `, ${o.reason}` : ""));
}
