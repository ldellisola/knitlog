import { libraryFor, measureChart, repeatsAcross, stitchesAfter, type ChartRow } from "./charts.ts";
import { applyOverride, pick, placeholders, resolvePattern, type ResolvedPattern, type ResolvedStep, type ResolvedWork } from "./resolve.ts";
import { describeSchemaError, patternSchemaErrors, projectSchemaErrors } from "./schema.ts";
import type { Override, Pattern, Project, Step, Values, Work } from "./types.ts";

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
  const errors = patternSchemaErrors(input);
  if (errors.length) return errors.map(describeSchemaError);
  const pattern = input as unknown as Pattern;

  const problems: Problem[] = [];
  const report: Report = (where, message) => problems.push({ where, message });
  checkArrayLengths(pattern, pattern.sizes.length, "", report);
  pattern.stitchPatterns?.forEach((p, i) => checkArrayLengths({ values: p.values }, pattern.sizes.length, `/stitchPatterns/${i}`, report));
  checkReferences(pattern, report);
  checkCharts(pattern, report);
  // Counting stitches is meaningless while the basics are wrong.
  return problems.length ? problems : checkSizes(pattern, pattern.sizes);
}

/** Problems in a project, including anything its overrides break. The pattern must itself be valid. */
export function checkProject(pattern: Pattern, input: unknown): Problem[] {
  const errors = projectSchemaErrors(input);
  if (errors.length) return errors.map(describeSchemaError);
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
    const isPerSize = Array.isArray(value) && value.length > 0 && value.every((v) => v === null || typeof v !== "object");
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

  /** Which sizes use something, by their place in `sizes`. */
  const sizesOf = (...uses: { sizes?: string[] }[]) => pattern.sizes.flatMap((size, i) => (uses.every((u) => !u.sizes || u.sizes.includes(size)) ? [i] : []));
  for (const p of pattern.stitchPatterns ?? []) {
    const used = pattern.parts
      .flatMap((part) => part.steps)
      .flatMap((step) => (step.work ?? []).filter((w) => usesPattern(w, { stitchPattern: p.id })).flatMap((w) => sizesOf(step, w).filter((i) => w.times === undefined || pick(w.times, i))));
    checkText(p.rows.join(" "), p.values, used, `stitch pattern ${p.id}`, report);
  }
  const plain = (text: string | undefined, where: string) => {
    for (const name of placeholders(text ?? "")) report(where, `{${name}} cannot be filled in here, only in steps, shaping and stitch patterns`);
  };
  plain(pattern.notes, "notes");
  for (const chart of pattern.charts ?? []) plain(chart.notes, `chart ${chart.id} notes`);
  for (const part of pattern.parts) plain(part.notes, `${part.id} notes`);

  const earlier = new Set<string>();
  for (const part of pattern.parts) {
    for (const from of part.startsFrom ?? []) if (!earlier.has(from)) report(part.id, `startsFrom "${from}", which is not an earlier part`);
    earlier.add(part.id);
    ids(part.steps, part.id);

    part.steps.forEach((step, at) => {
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
        if (work.anchor && !Object.hasOwn(chart?.anchors ?? {}, work.anchor)) report(where, `chart has no anchor "${work.anchor}"`);
        if (work.continues) checkContinues(work, part.steps.slice(0, at), where, report);
      }
      const active = sizesOf(step);
      checkText(step.text + (step.tip ?? ""), step.values, active, where, report);
      for (const s of step.shaping ?? [])
        checkText(s.text, s.values, s.changes ? active : active.filter((i) => pick(s.times, i)), where, report);
    });
  }
}

const usesPattern = (work: Work, id: { chart?: string; stitchPattern?: string }) =>
  (work.panels ?? [work]).some((w) => (id.chart ? w.chart === id.chart : w.stitchPattern === id.stitchPattern));

function checkContinues(work: Work, earlier: Step[], where: string, report: Report): void {
  if (!work.loop && !work.panels) report(where, "continues needs loop, because it is not known how many rows are left");
  for (const w of work.panels ?? [work])
    if (!earlier.some((s) => s.work?.some((e) => usesPattern(e, w)))) report(where, `"${w.chart ?? w.stitchPattern}" continues, but no earlier step of this part uses it`);
}

function checkText(text: string, values: Values = {}, sizes: number[], where: string, report: Report): void {
  const used = new Set(placeholders(text));
  for (const name of used)
    if (!Object.hasOwn(values, name)) report(where, `the text uses {${name}}, but there is no such value`);
    else if (sizes.some((i) => pick(values[name], i) === undefined)) report(where, `{${name}} is missing for some sizes`);
  for (const name of Object.keys(values)) if (!used.has(name)) report(where, `value "${name}" is not used in the text`);
}

function checkCharts(pattern: Pattern, report: Report): void {
  const library = libraryFor(pattern);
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
      if (row.error) return report(where, `row ${i + 1}: ${row.error}`);
      const below = rows[i - 1];
      if (!below || below.error) return;
      if (row.uses !== below.makes) report(where, `row ${i + 1} uses ${row.uses} sts, but row ${i} makes ${below.makes}`);
      // Otherwise it only works with one repeat across.
      else if (row.repeatUses !== below.repeatMakes)
        report(where, `in the repeat, row ${i + 1} uses ${row.repeatUses} sts, but row ${i} makes ${below.repeatMakes}. Check the first and last column of the repeat`);
    });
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

/** The stitch count after every step of one size, as worked out from the step before. Undefined when it cannot be known. Keys are part/step. */
export function stitchCounts(pattern: Pattern, size: string): Map<string, number | undefined> {
  const measured = new Map((pattern.charts ?? []).map((c) => [c.id, measureChart(c, libraryFor(pattern))]));
  return countStitches(resolvePattern(pattern, size), measured, () => {});
}

const signed = (n: number) => (n < 0 ? `- ${-n}` : `+ ${n}`);

/** Follows the stitch count through every step of one size. */
function countStitches(pattern: ResolvedPattern, measured: Map<string, ChartRow[]>, report: Report): Map<string, number | undefined> {
  const counted = new Map<string, number | undefined>();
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
      counted.set(where, after);
      count = step.stitchCount ?? after;
    }
    ends.set(part.id, count);
  }
  return counted;
}

/** Checks that patterns and shaping fit. Returns the stitch change, or undefined if it cannot be known. */
function checkWork(pattern: ResolvedPattern, step: ResolvedStep, before: number | undefined, measured: Map<string, ChartRow[]>, where: string, report: Report): number | undefined {
  const events = step.shaping.flatMap((s) => s.events);
  const shapedBy = (row: number) => events.filter((e) => e.row <= row).reduce((n, e) => n + e.change, 0);
  let fromCharts: number | undefined = 0;
  let row = 0;

  step.work.forEach((work, i) => {
    if (i < step.work.length - 1 && (work.loop || work.panels)) report(where, `only the last item in work can ${work.loop ? "loop" : "have panels"}`);
    if (work.panels && work.times > 1) report(where, "panels go on until the step ends, so give the step rows instead of times");
    const start: number | undefined = before === undefined || fromCharts === undefined ? undefined : before + fromCharts;
    // Shaping on the first row can come before the pattern, such as evenly spaced decreases, or after it, at the edges.
    const counts = start === undefined ? [] : [start + shapedBy(row), start + shapedBy(row + 1)];
    const height = work.panels ? 0 : rowsOf(pattern, work, measured).height;
    const open = work.loop || work.panels;
    const worked = !open ? height * work.times : step.rows === undefined ? undefined : Math.max(0, step.rows - row);

    let changes: (number | undefined)[];
    if (work.panels) {
      const sum = work.panels.reduce((n, p) => n + p.stitches, 0);
      if (counts.length && !counts.includes(sum)) report(where, `the panels cover ${sum} sts, but there are ${counts[0]}`);
      changes = work.panels.filter((p) => p.stitches > 0).map((p) => changeOf(pattern, { ...work, ...p }, [p.stitches], worked, measured, where, report));
    } else changes = [changeOf(pattern, work, counts, worked, measured, where, report)];
    for (const change of changes) fromCharts = fromCharts === undefined || change === undefined ? undefined : fromCharts + change;
    if (!open) row += height * work.times;
  });

  if (step.rows !== undefined) {
    if (row > step.rows) report(where, `the patterns need ${row} rows, but the step has ${step.rows}`);
    const last = Math.max(0, ...events.map((e) => e.row));
    if (last > step.rows) report(where, `shaping continues to row ${last}, but the step has ${step.rows}`);
  }
  return fromCharts === undefined ? undefined : fromCharts + shapedBy(Infinity);
}

type Which = { chart?: string; stitchPattern?: string };

/** A stitch pattern counts as rows that keep every stitch. */
function rowsOf(pattern: ResolvedPattern, { chart, stitchPattern }: Which, measured: Map<string, ChartRow[]>): { rows: ChartRow[]; height: number } {
  if (chart) return { rows: measured.get(chart)!, height: measured.get(chart)!.length };
  const { multiple = 1, plus = 0, rows } = pattern.stitchPatterns.find((p) => p.id === stitchPattern)!;
  return { rows: [{ uses: multiple + plus, makes: multiple + plus, repeatUses: multiple, repeatMakes: multiple }], height: rows.length };
}

/**
 * The stitches one chart or stitch pattern adds or removes, or undefined if that cannot be known.
 * `counts` has the stitches it can start with, empty when unknown. `worked` is its number of rows, undefined when worked to a length.
 */
function changeOf(
  pattern: ResolvedPattern,
  work: Which & Pick<ResolvedWork, "continues" | "fit">,
  counts: number[],
  worked: number | undefined,
  measured: Map<string, ChartRow[]>,
  where: string,
  report: Report,
): number | undefined {
  const { rows } = rowsOf(pattern, work, measured);
  const id = work.chart ?? work.stitchPattern;
  const [first, last] = [rows[0]!, rows.at(-1)!];
  const anchored = work.fit === "anchored";
  const same = last.makes === first.uses;
  const unknown = same ? 0 : undefined;
  // The stitches on the row where it goes on are not known here.
  if (work.continues && rows.some((r) => r.uses !== first.uses || r.makes !== first.uses)) return undefined;

  const repeated = worked === undefined || worked > rows.length;
  if (repeated && (last.repeatMakes !== first.repeatUses || (anchored && !same))) {
    const [uses, makes] = anchored ? [first.uses, last.makes] : [first.repeatUses, last.repeatMakes];
    report(where, `"${id}" cannot be repeated: ${anchored ? "it" : "its repeat"} starts with ${uses} sts and ends with ${makes}`);
    return undefined;
  }
  if (anchored || !counts.length) return unknown;

  const needs = `a multiple of ${first.repeatUses}${first.uses > first.repeatUses ? ` plus ${first.uses - first.repeatUses}` : ""}`;
  const count = counts.find((c) => repeatsAcross(first, c) !== undefined);
  if (count === undefined) {
    report(where, `${counts[0]} sts do not fit "${id}", which needs ${needs}`);
    return unknown;
  }
  // One row more than a whole chart tells whether it fits again.
  const after = stitchesAfter(rows, count, worked ?? rows.length + 1);
  if (after === undefined) {
    report(where, `"${id}" cannot be repeated: its ${count} sts become ${stitchesAfter(rows, count, rows.length)}, and it needs ${needs}`);
    return undefined;
  }
  return worked === undefined ? unknown : after - count;
}
