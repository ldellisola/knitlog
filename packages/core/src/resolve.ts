import type { Chart, Override, Part, Pattern, PerSize, Shaping, Step, StitchPattern, Values, Work } from "./types.ts";

export interface ResolvedPanel {
  chart?: string;
  stitchPattern?: string;
  stitches: number;
}

export interface ResolvedWork extends Omit<Work, "times" | "sizes" | "panels"> {
  times: number;
  panels?: ResolvedPanel[];
}

export interface ResolvedShaping {
  text: string;
  /** The stitch change on each row where it happens, in row order. */
  events: { row: number; change: number }[];
}

export interface ResolvedStep {
  id: string;
  text: string;
  tip?: string;
  worked: "round" | "flat";
  firstRow?: "right-side" | "wrong-side";
  work: ResolvedWork[];
  /** Known number of rows. Undefined when worked to a length or simply done. */
  rows?: number;
  length?: { cm: number; from: "step" | "part" };
  repeat?: { times: number; change: number };
  shaping: ResolvedShaping[];
  change: number;
  resetsCount: boolean;
  stitchCount?: number;
}

export interface ResolvedPart extends Omit<Part, "make" | "steps"> {
  make: number;
  steps: ResolvedStep[];
}

/** A pattern for one size: no per-size arrays left and all text filled in. */
export interface ResolvedPattern extends Omit<Pattern, "parts" | "charts" | "stitchPatterns"> {
  size: string;
  parts: ResolvedPart[];
  charts: Chart[];
  stitchPatterns: StitchPattern[];
}

/** The value for one size, by its place in `sizes`. */
export function pick<T>(value: PerSize<T> | undefined, size: number): T | undefined {
  return (Array.isArray(value) ? value[size] : value) ?? undefined;
}

export const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);

export function fill(text: string, values: Values | undefined, size: number): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(pick(values?.[name], size) ?? whole));
}

/** The same limits as the schema: one mistyped number must not ask for a billion rows. */
const MAX_COUNT = 10_000;
const LOWEST: Record<string, number> = { rows: 0, stitchCount: 0, times: 0, start: 1, every: 1, change: -MAX_COUNT };

/** Sets one override on a step. Returns false, and changes nothing, if the step has no such field or the value cannot be used there. */
export function applyOverride(step: Step, { field, value }: Override): boolean {
  const [head, ...rest] = field.split(".");
  if (head === "text") {
    if (typeof value !== "string") return false;
    step.text = value;
    return true;
  }
  if (head === "values") {
    if (!step.values || !Object.hasOwn(step.values, rest[0]!)) return false;
    step.values[rest[0]!] = value;
    return true;
  }
  if (typeof value !== "number") return false;
  const lowest = LOWEST[rest.at(-1) ?? head!];
  if (lowest !== undefined && !(Number.isInteger(value) && value >= lowest && value <= MAX_COUNT)) return false;
  if (head === "shaping") {
    const shaping = step.shaping?.[Number(rest[0])];
    const key = rest[1] as "start" | "every" | "times" | "change";
    if (!shaping || (shaping.changes && (key === "times" || key === "change"))) return false;
    shaping[key] = value;
    return true;
  }
  if (head === "length" || head === "repeat") {
    const target = step[head] as Record<string, unknown> | undefined;
    if (!target) return false;
    target[rest[0]!] = value;
    return true;
  }
  (step as unknown as Record<string, unknown>)[head!] = value;
  return true;
}

function resolveShaping(s: Shaping, size: number): ResolvedShaping | undefined {
  const times = s.changes?.length ?? pick(s.times, size);
  if (!times) return undefined; // null or 0: not for this size
  const change = pick(s.change, size) ?? 0;
  return {
    text: fill(s.text, s.values, size),
    events: Array.from({ length: times }, (_, i) => ({
      row: s.start + i * (s.every ?? 1),
      change: s.changes?.[i] ?? change,
    })),
  };
}

export function resolvePattern(pattern: Pattern, size: string, overrides: Override[] = []): ResolvedPattern {
  const at = pattern.sizes.indexOf(size);
  if (at < 0) throw new Error(`${pattern.name} has no size "${size}"`);
  const forSize = (x: { sizes?: string[] }) => !x.sizes || x.sizes.includes(size);
  const charts = pattern.charts ?? [];
  const stitchPatterns = pattern.stitchPatterns ?? [];
  const height = (w: { chart?: string; stitchPattern?: string }) =>
    (charts.find((c) => c.id === w.chart) ?? stitchPatterns.find((p) => p.id === w.stitchPattern))?.rows.length ?? 0;

  const resolveStep = (part: Part, original: Step): ResolvedStep => {
    const step = structuredClone(original);
    for (const o of overrides) if (o.part === part.id && o.step === step.id) applyOverride(step, o);

    const timesHere = (w: Work) => (w.times === undefined ? 1 : (pick(w.times, at) ?? 0));
    const work = (step.work ?? [])
      .filter((w) => forSize(w) && timesHere(w) > 0)
      .map(({ sizes: _, panels, ...w }): ResolvedWork => ({
        ...w,
        times: timesHere(w),
        ...(panels && { panels: panels.map((p) => ({ ...p, stitches: pick(p.stitches, at) ?? 0 })) }),
      }));
    const finite = work.length > 0 && work.every((w) => !w.loop && !w.panels);
    const cm = pick(step.length?.cm, at);
    const times = pick(step.repeat?.times, at);
    return {
      id: step.id,
      text: fill(step.text, step.values, at),
      tip: step.tip && fill(step.tip, step.values, at),
      worked: step.worked ?? part.worked,
      firstRow: step.firstRow,
      work,
      rows: pick(step.rows, at) ?? (finite ? work.reduce((n, w) => n + height(w) * w.times, 0) : undefined),
      length: step.length && cm !== undefined ? { cm, from: step.length.from } : undefined,
      repeat: times !== undefined ? { times, change: pick(step.repeat?.change, at) ?? 0 } : undefined,
      shaping: (step.shaping ?? []).map((s) => resolveShaping(s, at)).filter((s) => s !== undefined),
      change: pick(step.change, at) ?? 0,
      resetsCount: step.resetsCount ?? false,
      stitchCount: pick(step.stitchCount, at),
    };
  };

  return {
    ...pattern,
    size,
    charts,
    stitchPatterns: stitchPatterns.map((p) => ({ ...p, rows: p.rows.map((row) => fill(row, p.values, at)) })),
    parts: pattern.parts.map((part) => ({
      ...part,
      make: part.make ?? 1,
      steps: part.steps.filter(forSize).map((s) => resolveStep(part, s)),
    })),
  };
}
