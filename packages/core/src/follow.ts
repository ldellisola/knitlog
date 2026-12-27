import type { ResolvedPattern, ResolvedStep } from "./resolve.ts";
import type { StepProgress } from "./types.ts";

export interface PatternRow {
  chart?: string;
  stitchPattern?: string;
  /** Row of the chart or stitch pattern, from 1. */
  row: number;
  of: number;
  /** Which side is facing. Always right-side in the round. */
  side: "right-side" | "wrong-side";
  /** Stitches covered, when patterns sit side by side. */
  stitches?: number;
}

export interface RowGuide {
  row: number;
  /** One entry, or one per panel in knitting order. Empty when there is no pattern to follow. */
  patterns: PatternRow[];
  shaping: { text: string; change: number; time: number; of: number }[];
}

/** What to do on one row of a step (rows count from 1). */
export function guideRow(pattern: ResolvedPattern, step: ResolvedStep, row: number): RowGuide {
  return {
    row,
    patterns: patternsOn(pattern, step, row),
    shaping: step.shaping.flatMap((s) => {
      const i = s.events.findIndex((e) => e.row === row);
      return i < 0 ? [] : [{ text: s.text, change: s.events[i]!.change, time: i + 1, of: s.events.length }];
    }),
  };
}

function patternsOn(pattern: ResolvedPattern, step: ResolvedStep, row: number): PatternRow[] {
  const locate = (w: { chart?: string; stitchPattern?: string; stitches?: number }, into: number): PatternRow => {
    const chart = pattern.charts.find((c) => c.id === w.chart);
    const of = (chart ?? pattern.stitchPatterns.find((p) => p.id === w.stitchPattern)!).rows.length;
    const startsWrong = chart?.firstRow === "wrong-side";
    const wrong = step.worked === "flat" && (into % 2 === 1) !== startsWrong;
    return {
      ...(chart ? { chart: chart.id } : { stitchPattern: w.stitchPattern }),
      row: (into % of) + 1,
      of,
      side: wrong ? "wrong-side" : "right-side",
      ...(w.stitches !== undefined && { stitches: w.stitches }),
    };
  };

  let into = row - 1;
  for (const work of step.work) {
    if (work.panels) return work.panels.filter((p) => p.stitches > 0).map((p) => locate(p, into));
    const here = locate(work, into);
    if (work.loop || into < here.of * work.times) return [here];
    into -= here.of * work.times;
  }
  return [];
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
