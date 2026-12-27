import { libraryFor, measureChart, type ChartRow } from "./charts.ts";
import { applyOverride, pick, placeholders, resolvePattern, type ResolvedPattern, type ResolvedStep } from "./resolve.ts";
import { describeSchemaError, matchesPatternSchema, matchesProjectSchema } from "./schema.ts";
import type { Override, Pattern, Project, Values } from "./types.ts";

export interface Problem {
  where: string;
  message: string;
  /** Sizes affected. Absent when the file itself is wrong, rather than its numbers for a size. */
  sizes?: string[];
}

export const formatProblem = (p: Problem): string => `${p.sizes ? p.sizes.join(", ") + " " : ""}${p.where}: ${p.message}`;

/** In a project, broken numbers (usually from an override) are only a warning: you may know better. */
export const isWarning = (p: Problem): boolean => p.sizes !== undefined;

type Report = (where: string, message: string) => void;

/** Every problem in a pattern; an empty list means it is good to knit. */
export function checkPattern(input: unknown): Problem[] {
  if (!matchesPatternSchema(input)) return (matchesPatternSchema.errors ?? []).map(describeSchemaError);
  const pattern = input as unknown as Pattern;

  const problems: Problem[] = [];
  const report: Report = (where, message) => problems.push({ where, message });
  checkArrayLengths(pattern, pattern.sizes.length, "", report);
  checkReferences(pattern, report);
  checkCharts(pattern, report);
  // Counting stitches is meaningless while the basics are wrong.
  return problems.length ? problems : checkSizes(pattern, pattern.sizes);
}

/** Problems in a project, including anything its overrides break. The pattern must itself be valid. */
export function checkProject(pattern: Pattern, input: unknown): Problem[] {
  if (!matchesProjectSchema(input)) return (matchesProjectSchema.errors ?? []).map(describeSchemaError);
  const project = input as unknown as Project;

  const problems: Problem[] = [];
  const report: Report = (where, message) => problems.push({ where, message });
  if (project.patternId !== pattern.id) report("patternId", `is "${project.patternId}", but the pattern is "${pattern.id}"`);
  if (project.patternVersion !== pattern.version)
    report("patternVersion", `is ${project.patternVersion}, but the pattern is at version ${pattern.version}`);
  if (!pattern.sizes.includes(project.size)) report("size", `"${project.size}" is not one of ${pattern.sizes.join(", ")}`);
  for (const y of project.yarns ?? []) if (!pattern.yarns.some((p) => p.id === y.for)) report("yarns", `unknown yarn "${y.for}"`);
  for (const n of project.needles ?? []) if (!pattern.needles.some((p) => p.id === n.for)) report("needles", `unknown needle "${n.for}"`);

  const find = (part: string, step: string) => pattern.parts.find((p) => p.id === part)?.steps.find((s) => s.id === step);
  for (const o of project.overrides ?? []) {
    const step = find(o.part, o.step);
    if (!step) report("overrides", `there is no step ${o.part}/${o.step}`);
    else if (!applyOverride(structuredClone(step), o)) report("overrides", `cannot set ${o.field} on ${o.part}/${o.step} to ${JSON.stringify(o.value)}`);
  }
  for (const key of Object.keys(project.progress ?? {})) {
    const [, part, copy, step] = /^(.+)#(\d+)\/(.+)$/.exec(key)!;
    const make = pattern.parts.find((p) => p.id === part)?.make ?? 1;
    if (!find(part!, step!) || Number(copy) > make) report("progress", `there is no step ${key}`);
  }
  return problems.length ? problems : checkSizes(pattern, [project.size], project.overrides);
}

/** Arrays of plain values are per-size, except in these fields. */
const NOT_PER_SIZE = new Set(["sizes", "charts", "stitchPatterns", "changes", "notions", "startsFrom"]);

function checkArrayLengths(node: unknown, sizes: number, path: string, report: Report): void {
  if (node === null || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (!Array.isArray(node) && NOT_PER_SIZE.has(key)) continue;
    const isPerSize = Array.isArray(value) && value.every((v) => v === null || typeof v !== "object");
    if (isPerSize && value.length !== sizes) report(`${path}/${key}`, `has ${value.length} values for ${sizes} sizes`);
    checkArrayLengths(value, sizes, `${path}/${key}`, report);
  }
}

function checkReferences(pattern: Pattern, report: Report): void {
  const ids = (list: { id: string }[] | undefined, where: string): Set<string> => {
    const seen = new Set<string>();
    for (const { id } of list ?? []) {
      if (seen.has(id)) report(where, `"${id}" is used twice`);
      seen.add(id);
    }
    return seen;
  };
  const yarns = ids(pattern.yarns, "yarns");
  const needles = ids(pattern.needles, "needles");
  const charts = ids(pattern.charts, "charts");
  const written = ids(pattern.stitchPatterns, "stitchPatterns");
  ids(pattern.parts, "parts");

  if (pattern.background && !yarns.has(pattern.background)) report("background", `unknown yarn "${pattern.background}"`);
  if (pattern.gauge?.needle && !needles.has(pattern.gauge.needle)) report("gauge", `unknown needle "${pattern.gauge.needle}"`);
  for (const chart of pattern.charts ?? [])
    for (const { yarn } of Object.values(chart.legend))
      if (yarn && !yarns.has(yarn)) report(`chart ${chart.id}`, `unknown yarn "${yarn}"`);

  const earlier = new Set<string>();
  for (const part of pattern.parts) {
    for (const from of part.startsFrom ?? []) if (!earlier.has(from)) report(part.id, `startsFrom "${from}", which is not an earlier part`);
    earlier.add(part.id);
    ids(part.steps, part.id);

    for (const step of part.steps) {
      const where = `${part.id}/${step.id}`;
      const applies = (sizes?: string[]) => {
        for (const s of sizes ?? []) if (!pattern.sizes.includes(s)) report(where, `unknown size "${s}"`);
      };
      applies(step.sizes);
      for (const work of step.work ?? []) {
        applies(work.sizes);
        for (const w of work.panels ?? [work]) {
          if (w.chart && !charts.has(w.chart)) report(where, `unknown chart "${w.chart}"`);
          if (w.stitchPattern && !written.has(w.stitchPattern)) report(where, `unknown stitch pattern "${w.stitchPattern}"`);
        }
        const chart = pattern.charts?.find((c) => c.id === work.chart);
        if (work.anchor && !(work.anchor in (chart?.anchors ?? {}))) report(where, `chart has no anchor "${work.anchor}"`);
      }
      const active = pattern.sizes.map((_, i) => i).filter((i) => !step.sizes || step.sizes.includes(pattern.sizes[i]!));
      checkText(step.text + (step.tip ?? ""), step.values, active, where, report);
      for (const s of step.shaping ?? [])
        checkText(s.text, s.values, s.changes ? active : active.filter((i) => pick(s.times, i)), where, report);
    }
  }
}

function checkText(text: string, values: Values = {}, sizes: number[], where: string, report: Report): void {
  const used = new Set(placeholders(text));
  for (const name of used)
    if (!(name in values)) report(where, `the text uses {${name}}, but there is no such value`);
    else if (sizes.some((i) => pick(values[name], i) === undefined)) report(where, `{${name}} is missing for some sizes`);
  for (const name of Object.keys(values)) if (!used.has(name)) report(where, `value "${name}" is not used in the text`);
}

function checkCharts(pattern: Pattern, report: Report): void {
  const library = libraryFor(pattern);
  const works = pattern.parts.flatMap((p) => p.steps).flatMap((s) => s.work ?? []);
  for (const chart of pattern.charts ?? []) {
    const where = `chart ${chart.id}`;
    const width = [...chart.rows[0]!].length;
    if (chart.rows.some((r) => [...r].length !== width)) {
      report(where, "rows have different widths");
      continue;
    }
    const columns = [...(chart.repeat ?? []), ...Object.values(chart.anchors ?? {})];
    if (columns.some((c) => c > width) || (chart.repeat && chart.repeat[0] > chart.repeat[1])) report(where, `repeat or anchor is outside its ${width} columns`);

    const rows = measureChart(chart, library);
    rows.forEach((row, i) => {
      if (row.error) report(where, `row ${i + 1}: ${row.error}`);
      else if (i > 0 && !rows[i - 1]!.error && row.uses !== rows[i - 1]!.makes)
        report(where, `row ${i + 1} uses ${row.uses} sts, but row ${i} makes ${rows[i - 1]!.makes}`);
    });
    const stacked = works.some((w) => (w.loop || w.times !== undefined || w.panels) && (w.panels ?? [w]).some((x) => x.chart === chart.id));
    if (stacked && !rows.some((r) => r.error) && rows[0]!.uses !== rows.at(-1)!.makes)
      report(where, `row 1 uses ${rows[0]!.uses} sts, but the last row makes ${rows.at(-1)!.makes}, so it cannot be repeated`);
  }
}

function checkSizes(pattern: Pattern, sizes: string[], overrides?: Override[]): Problem[] {
  const merged = new Map<string, Problem>();
  const measured = new Map((pattern.charts ?? []).map((c) => [c.id, measureChart(c, libraryFor(pattern))]));
  for (const size of sizes)
    countStitches(resolvePattern(pattern, size, overrides), measured, (where, message) => {
      const key = where + message;
      const known = merged.get(key);
      if (known) known.sizes!.push(size);
      else merged.set(key, { where, message, sizes: [size] });
    });
  return [...merged.values()];
}

const signed = (n: number) => (n < 0 ? `- ${-n}` : `+ ${n}`);

/** Follows the stitch count through every step of one size. */
function countStitches(pattern: ResolvedPattern, measured: Map<string, ChartRow[]>, report: Report): void {
  const ends = new Map<string, number | undefined>();
  for (const part of pattern.parts) {
    let count: number | undefined;
    if (part.startsFrom) {
      count = 0;
      for (const id of part.startsFrom) {
        const end = ends.get(id);
        const make = pattern.parts.find((p) => p.id === id)!.make;
        count = count === undefined || end === undefined ? undefined : count + end * make;
      }
    }
    for (const step of part.steps) {
      const where = `${part.id}/${step.id}`;
      const change = checkWork(pattern, step, count, measured, where, report);
      const total = change === undefined ? undefined : change + step.change + (step.repeat ? step.repeat.times * step.repeat.change : 0);
      const after: number | undefined = step.resetsCount || count === undefined || total === undefined ? undefined : count + total;
      if (after !== undefined && after < 0) report(where, `${count} ${signed(total!)} leaves fewer than 0 sts`);
      else if (after !== undefined && step.stitchCount !== undefined && after !== step.stitchCount)
        report(where, `${count} ${signed(total!)} = ${after} sts, but stitchCount says ${step.stitchCount}`);
      count = step.stitchCount ?? after;
    }
    ends.set(part.id, count);
  }
}

/** Checks that patterns and shaping fit. Returns the stitch change, or undefined if it cannot be known. */
function checkWork(pattern: ResolvedPattern, step: ResolvedStep, before: number | undefined, measured: Map<string, ChartRow[]>, where: string, report: Report): number | undefined {
  const events = step.shaping.flatMap((s) => s.events);
  const shapedBy = (row: number) => events.filter((e) => e.row <= row).reduce((n, e) => n + e.change, 0);
  let fromCharts: number | undefined = 0;
  let row = 0;

  step.work.forEach((work, i) => {
    if (work.loop && i < step.work.length - 1) report(where, "only the last item in work can loop");
    const count = before === undefined || fromCharts === undefined ? undefined : before + fromCharts + shapedBy(row + 1);

    if (work.panels) {
      const sum = work.panels.reduce((n, p) => n + p.stitches, 0);
      if (count !== undefined && sum !== count) report(where, `the panels cover ${sum} sts, but there are ${count}`);
      for (const p of work.panels) fits(pattern, p, p.stitches, measured, where, report);
      return;
    }
    const rows = work.chart ? measured.get(work.chart)! : undefined;
    const net = rows ? rows.at(-1)!.makes - rows[0]!.uses : 0;
    if (work.fit !== "anchored" && count !== undefined) {
      const repeats = fits(pattern, work, count, measured, where, report);
      if (rows && net !== 0) {
        const perRepeat = rows.at(-1)!.repeatMakes - rows[0]!.repeatUses;
        fromCharts = repeats === undefined ? undefined : fromCharts! + repeats * perRepeat + (net - perRepeat);
      }
    } else if (net !== 0) fromCharts = undefined;

    const height = rows?.length ?? pattern.stitchPatterns.find((p) => p.id === work.stitchPattern)!.rows.length;
    if (!work.loop) row += height * work.times;
  });

  if (step.rows !== undefined) {
    if (row > step.rows) report(where, `the patterns need ${row} rows, but the step has ${step.rows}`);
    const last = Math.max(0, ...events.map((e) => e.row));
    if (last > step.rows) report(where, `shaping continues to row ${last}, but the step has ${step.rows}`);
  }
  return fromCharts === undefined ? undefined : fromCharts + shapedBy(Infinity);
}

/** The number of whole repeats in `count` stitches, or undefined (and a problem) if it does not divide. */
function fits(pattern: ResolvedPattern, work: { chart?: string; stitchPattern?: string }, count: number, measured: Map<string, ChartRow[]>, where: string, report: Report): number | undefined {
  let multiple: number;
  let plus: number;
  if (work.chart) {
    const first = measured.get(work.chart)![0]!;
    multiple = first.repeatUses;
    plus = first.uses - first.repeatUses;
  } else {
    const written = pattern.stitchPatterns.find((p) => p.id === work.stitchPattern)!;
    multiple = written.multiple ?? 1;
    plus = written.plus ?? 0;
  }
  const repeats = (count - plus) / multiple;
  if (Number.isInteger(repeats) && repeats >= 0) return repeats;
  report(where, `${count} sts do not fit "${work.chart ?? work.stitchPattern}", which needs a multiple of ${multiple}${plus ? ` plus ${plus}` : ""}`);
  return undefined;
}

