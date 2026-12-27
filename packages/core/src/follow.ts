import { libraryFor, measureChart, stitchesAfter } from "./charts.ts";
import type { ResolvedPattern, ResolvedStep, ResolvedWork } from "./resolve.ts";
import type { Chart, StepProgress } from "./types.ts";

export interface PatternRow {
  chart?: string;
  stitchPattern?: string;
  /** Row of the chart or stitch pattern, from 1. */
  row: number;
  of: number;
  /** Which side is facing. Always right-side in the round. */
  side: "right-side" | "wrong-side";
  /** Stitches covered at the start of the row, when patterns sit side by side. Absent once shaping has changed them. */
  stitches?: number;
  /** This pattern continues from an earlier step, but nobody counted the rows there, so it starts at row 1. */
  uncounted?: true;
}

export interface RowGuide {
  row: number;
  /** One entry, or one per panel in knitting order. Empty when there is no pattern to follow. */
  patterns: PatternRow[];
  shaping: { text: string; change: number; time: number; of: number }[];
}

type Which = { chart?: string; stitchPattern?: string };
type Side = PatternRow["side"];

/** For each pattern that continues in a step: the last row worked of it before. */
export type Carried = Map<string, { row: number; side: Side; flat: boolean }>;

const idOf = (w: Which) => (w.chart ? `chart/${w.chart}` : `stitchPattern/${w.stitchPattern}`);
const patternsIn = (work: ResolvedWork): Which[] => work.panels ?? [work];

/** What to do on one row of a step (rows count from 1). `carried` comes from carriedOver. */
export function guideRow(pattern: ResolvedPattern, step: ResolvedStep, row: number, carried: Carried = new Map()): RowGuide {
  return {
    row,
    patterns: patternsOn(pattern, step, row, carried),
    shaping: step.shaping.flatMap((s) => {
      const i = s.events.findIndex((e) => e.row === row);
      return i < 0 ? [] : [{ text: s.text, change: s.events[i]!.change, time: i + 1, of: s.events.length }];
    }),
  };
}

function patternsOn(pattern: ResolvedPattern, step: ResolvedStep, row: number, carried: Carried): PatternRow[] {
  const chartOf = (w: Which) => pattern.charts.find((c) => c.id === w.chart);
  const heightOf = (w: Which) => (chartOf(w) ?? pattern.stitchPatterns.find((p) => p.id === w.stitchPattern)!).rows.length;
  const wrong = step.worked === "flat" && ((row - 1) % 2 === 1) !== startsOnWrongSide(step, chartOf, heightOf, carried);
  // How shaping spreads over the panels is not known.
  const shaped = step.shaping.some((s) => s.events[0]!.row < row);
  const locate = (work: ResolvedWork, w: Which & { stitches?: number }, into: number): PatternRow => {
    const chart = chartOf(w);
    const of = heightOf(w);
    const last = work.continues ? carried.get(idOf(w)) : undefined;
    const from = (last?.row ?? 0) % of;
    let { stitches } = w;
    if (shaped) stitches = undefined;
    else if (chart && stitches !== undefined) stitches = stitchesAfter(measureChart(chart, libraryFor(pattern)), stitches, into, from);
    return {
      ...(chart ? { chart: chart.id } : { stitchPattern: w.stitchPattern }),
      row: ((from + into) % of) + 1,
      of,
      side: wrong ? "wrong-side" : "right-side",
      ...(stitches !== undefined && { stitches }),
      ...(work.continues && !last && { uncounted: true }),
    };
  };

  let into = row - 1;
  for (const work of step.work) {
    if (work.panels) return work.panels.filter((p) => p.stitches > 0).map((p) => locate(work, p, into));
    const height = heightOf(work) * work.times;
    if (work.loop || into < height) return [locate(work, work, into)];
    into -= height;
  }
  return [];
}

/**
 * Sides alternate through the whole step. Where that begins is settled by the step itself, by the row a
 * continued pattern stopped on, or by a chart that states its side. Otherwise the first chart starts on the right side.
 */
function startsOnWrongSide(step: ResolvedStep, chartOf: (w: Which) => Chart | undefined, heightOf: (w: Which) => number, carried: Carried): boolean {
  if (step.firstRow) return step.firstRow === "wrong-side";
  let before = 0;
  let assumed: boolean | undefined;
  for (const work of step.work) {
    const odd = before % 2 === 1;
    for (const w of patternsIn(work)) {
      const last = work.continues ? carried.get(idOf(w)) : undefined;
      const chart = chartOf(w);
      if (last?.flat) return (last.side === "right-side") !== odd;
      if (!last && chart?.firstRow) return (chart.firstRow === "wrong-side") !== odd;
      if (chart) assumed ??= odd;
    }
    if (work.panels || work.loop) break;
    before += heightOf(work) * work.times;
  }
  return assumed ?? false;
}

/** Where the patterns that continue in a step stopped before, by the rows counted in the earlier steps of the part. Patterns whose rows were not counted are missing. */
export function carriedOver(pattern: ResolvedPattern, ref: StepRef, progress: Record<string, StepProgress> = {}): Carried {
  const carried: Carried = new Map();
  const wanted = new Set(ref.step.work.filter((w) => w.continues).flatMap(patternsIn).map(idOf));
  if (!wanted.size) return carried;
  const own = listSteps(pattern).filter((s) => s.part === ref.part && s.copy === ref.copy);
  for (const earlier of own.slice(0, own.findIndex((s) => s.key === ref.key)).reverse()) {
    const used = earlier.step.work.flatMap(patternsIn).map(idOf).filter((id) => wanted.has(id));
    if (!used.length) continue;
    const { row, done } = progress[earlier.key] ?? {};
    const rows = row || (done && earlier.step.rows) || 0;
    if (!rows) used.forEach((id) => wanted.delete(id));
    const before = carriedOver(pattern, earlier, progress);
    for (let r = rows; r > 0 && used.some((id) => wanted.has(id)); r--)
      for (const p of patternsOn(pattern, earlier.step, r, before))
        if (wanted.delete(idOf(p)) && !p.uncounted) carried.set(idOf(p), { row: p.row, side: p.side, flat: earlier.step.worked === "flat" });
  }
  return carried;
}

export interface StepRef {
  /** Progress key: part#copy/step. */
  key: string;
  part: string;
  copy: number;
  step: ResolvedStep;
}

/** Every step in knitting order, with parts made more than once listed again. */
export function listSteps(pattern: ResolvedPattern): StepRef[] {
  return pattern.parts.flatMap((part) =>
    Array.from({ length: part.make }, (_, i) => i + 1).flatMap((copy) =>
      part.steps.map((step) => ({ key: `${part.id}#${copy}/${step.id}`, part: part.id, copy, step })),
    ),
  );
}

/** The first step that is not done, or undefined when everything is. */
export function nextStep(pattern: ResolvedPattern, progress: Record<string, StepProgress> = {}): StepRef | undefined {
  return listSteps(pattern).find((s) => !progress[s.key]?.done);
}
