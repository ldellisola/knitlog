// Which numbers of a step can be changed in a project, and which belong together.
import { fill, resolvePattern, type Override, type Pattern, type PerSize, type Problem, type Step } from "@knitlog/core";

export interface Adjustable {
  /** The override fields that change together: the instruction itself first, then its number in the text. */
  fields: string[];
  label: string;
  unit?: "cm";
  whole: boolean;
  /** What the pattern says for this size. */
  value: number;
  /** The shaping it belongs to, in the words of the pattern. */
  about?: string;
}

interface Candidate extends Omit<Adjustable, "value"> {
  field: string;
  raw: PerSize<number | string>;
}

export function adjustables(step: Step, size: number): Adjustable[] {
  const at = (raw: PerSize<number | string>) => (Array.isArray(raw) ? raw[size] : raw);
  const numbers = candidates(step, size).filter((c) => typeof at(c.raw) === "number");
  const texts = Object.entries(step.values ?? {}).filter(([, raw]) => typeof at(raw) === "number");

  // The text repeats a number if the two agree in every size. When it could be more than one, they stay apart.
  const agrees = (c: Candidate, raw: PerSize<number | string>) => sameEverySize(c.raw, raw);
  const linked = new Map<string, string>();
  for (const c of numbers) {
    const matches = texts.filter(([, raw]) => agrees(c, raw));
    if (matches.length === 1 && numbers.filter((n) => agrees(n, matches[0]![1])).length === 1) linked.set(c.field, matches[0]![0]);
  }
  const inText = new Set(linked.values());
  return [
    ...numbers.map(({ field, raw, ...rest }) => ({
      ...rest,
      fields: linked.has(field) ? [field, `values.${linked.get(field)}`] : [field],
      value: at(raw) as number,
    })),
    ...texts
      .filter(([name]) => !inText.has(name))
      .map(([name, raw]) => ({ fields: [`values.${name}`], label: `“${name}” in the text`, whole: false, value: at(raw) as number })),
  ];
}

function sameEverySize(a: PerSize<number | string>, b: PerSize<number | string>): boolean {
  if (!Array.isArray(a) && !Array.isArray(b)) return a === b;
  const sizes = Array.isArray(a) ? a.length : (b as unknown[]).length;
  return Array.from({ length: sizes }, (_, i) => [a, b].map((v) => (Array.isArray(v) ? v[i] : v))).every(([x, y]) => x === y);
}

function candidates(step: Step, size: number): Candidate[] {
  const list: Candidate[] = [];
  const add = (field: string, label: string, raw: PerSize<number> | undefined, { unit, about }: Pick<Adjustable, "unit" | "about"> = {}) => {
    if (raw !== undefined) list.push({ field, fields: [], label, raw, unit, whole: unit !== "cm", about });
  };
  add("length.cm", step.length?.from === "part" ? "Length from the start of the part" : "Length of this step", step.length?.cm, { unit: "cm" });
  add("rows", "Rows", step.rows);
  add("repeat.times", "Times to repeat", step.repeat?.times);
  add("repeat.change", "Stitches added or removed each time", step.repeat?.change);
  step.shaping?.forEach((s, i) => {
    const times = Array.isArray(s.times) ? s.times[size] : s.times;
    if (!s.changes && !times) return; // not for this size
    const about = fill(s.text, s.values, size);
    add(`shaping.${i}.start`, "First row", s.start, { about });
    add(`shaping.${i}.every`, "Once every … rows", s.every, { about });
    if (s.changes) return;
    add(`shaping.${i}.times`, "Times", s.times, { about });
    add(`shaping.${i}.change`, "Stitches added or removed each time", s.change, { about });
  });
  add("change", "Stitches added or removed", step.change);
  add("stitchCount", "Stitches after this step", step.stitchCount);
  return list;
}

export interface Place {
  part: string;
  step: string;
}
const isAt = (o: Override, { part, step }: Place) => o.part === part && o.step === step;

export function findOverride(overrides: Override[], place: Place, item: Adjustable): Override | undefined {
  return overrides.find((o) => isAt(o, place) && o.field === item.fields[0]) ?? overrides.find((o) => isAt(o, place) && item.fields.includes(o.field));
}

/** Sets every field of the item, keeping its place in the list. The pattern's own value, or undefined, removes them. */
export function setOverride(overrides: Override[], place: Place, item: Adjustable, value: number | undefined, reason?: string): Override[] {
  const mine = (o: Override) => isAt(o, place) && item.fields.includes(o.field);
  const rest = overrides.filter((o) => !mine(o));
  if (value === undefined || value === item.value) return rest;
  const added = item.fields.map((field, i): Override => ({ part: place.part, step: place.step, field, value, ...(i === 0 && reason?.trim() && { reason }) }));
  const index = overrides.findIndex(mine);
  return index < 0 ? [...rest, ...added] : rest.toSpliced(index, 0, ...added);
}

/** A problem with the numbers of a step, with the names that the knitter sees instead of ids. */
export function describeWarning(pattern: Pattern, size: string, { where, message }: Problem): string {
  const [partId, stepId] = where.split("/");
  const part = resolvePattern(pattern, size).parts.find((p) => p.id === partId);
  const step = part?.steps.findIndex((s) => s.id === stepId) ?? -1;
  const named = [...(pattern.charts ?? []), ...(pattern.stitchPatterns ?? [])];
  const words = message
    .replace("stitchCount says", "the pattern expects")
    .replace(/"([^"]+)"/g, (quoted, id: string) => {
      const name = named.find((n) => n.id === id)?.name;
      return name ? `“${name}”` : quoted;
    });
  return `${part && step >= 0 ? `${part.name}, step ${step + 1}` : where}: ${words}`;
}
