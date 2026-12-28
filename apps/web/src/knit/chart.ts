// Reading a chart row: which stitches it has, and how to say them in the direction they are knitted.
import { libraryFor, measureChart, repeatsAcross, stitchLibrary, type Chart, type Pattern, type PatternRow, type Project, type ResolvedPattern, type Stitch } from "@knitlog/core";

export type AnyPattern = Pattern | ResolvedPattern;
export type Side = PatternRow["side"];

export interface ChartStitch {
  id: string;
  stitch: Stitch;
  yarn: string;
  /** First cell, counted from the left starting at 1. */
  column: number;
  width: number;
  /** The legend names a stitch, so a symbol is wanted even for plain knit. */
  named: boolean;
}

export const backgroundYarn = (pattern: AnyPattern): string => pattern.background ?? pattern.yarns[0]!.id;

/** The stitches of one row (row 1 is the bottom one), from left to right as drawn. */
export function rowStitches(pattern: AnyPattern, chart: Chart, row: number): ChartStitch[] {
  const library = libraryFor(pattern);
  const cells = [...(chart.rows[chart.rows.length - row] ?? "")];
  const found: ChartStitch[] = [];
  for (let i = 0; i < cells.length; ) {
    const entry = chart.legend[cells[i]!] ?? {};
    const id = entry.stitch ?? "k";
    const stitch = library[id] ?? { name: id, abbr: id, uses: 1, makes: 1, instructions: "" };
    const width = stitch.width ?? 1;
    found.push({ id, stitch, yarn: entry.yarn ?? backgroundYarn(pattern), column: i + 1, width, named: entry.stitch !== undefined });
    i += width;
  }
  return found;
}

/**
 * How many times to draw the repeat of a chart. A motif that crosses the edge of the repeat only shows next to another
 * one. `stitches` is the width at the start of `row`, if known: a repeat worked once is drawn once.
 */
export function copiesToDraw(pattern: AnyPattern, chart: Chart, row = 1, stitches?: number): number {
  const rows = measureChart(chart, libraryFor(pattern));
  const { repeatUses } = rows[0]!;
  // A repeat that grows or shrinks is a wedge, and wedges do not fit side by side.
  if (repeatUses !== rows.at(-1)!.repeatMakes) return 1;
  const [from, to] = chart.repeat ?? [1, chart.rows[0]!.length];
  const enough = to - from < 12 ? 3 : 2;
  const real = stitches === undefined ? undefined : repeatsAcross(rows[row - 1]!, stitches);
  return Math.max(1, Math.min(enough, real ?? enough));
}

/** The most stitches a chart is worked over, or undefined when it is not only used in panels. */
export function widestPanel(pattern: ResolvedPattern, chart: Chart): number | undefined {
  const works = pattern.parts.flatMap((p) => p.steps).flatMap((s) => s.work);
  if (works.some((w) => w.chart === chart.id)) return undefined;
  const widths = works.flatMap((w) => w.panels ?? []).filter((p) => p.chart === chart.id).map((p) => p.stitches);
  return widths.length ? Math.max(...widths) : undefined;
}

/** Every different stitch and yarn combination in a chart, bottom row first. */
export function symbolsIn(pattern: AnyPattern, chart: Chart): ChartStitch[] {
  const seen = new Map<string, ChartStitch>();
  for (let row = 1; row <= chart.rows.length; row++)
    for (const s of rowStitches(pattern, chart, row)) {
      const key = `${s.id} ${s.yarn} ${s.named}`;
      if (!seen.has(key)) seen.set(key, s);
    }
  return [...seen.values()];
}

/** Whether the colour of a stitch matters in this chart. */
export function isColourwork(pattern: AnyPattern, chart: Chart): boolean {
  return symbolsIn(pattern, chart).some((s) => s.id !== "none" && s.yarn !== backgroundYarn(pattern));
}

/** Whether a chart is knitted back and forth in any step. */
export function isFlat(pattern: AnyPattern, chart: Chart): boolean {
  const worked = pattern.parts.flatMap((part) =>
    part.steps.filter((step) => step.work?.some((work) => (work.panels ?? [work]).some((w) => w.chart === chart.id))).map((step) => step.worked ?? part.worked),
  );
  return worked.length ? worked.includes("flat") : chart.firstRow !== undefined;
}

// The library describes wrong-side work in words only; these are the usual short forms.
const WRONG_SIDE_ABBR: Record<string, string> = {
  k: "p",
  p: "k",
  "k-tbl": "p tbl",
  "p-tbl": "k tbl",
  sl: "sl wyif",
  k2tog: "p2tog",
  ssk: "ssp",
  p2tog: "k2tog",
  k3tog: "p3tog",
  m1l: "m1lp",
  m1r: "m1rp",
  kfb: "pfb",
};

export function abbreviation({ id, stitch }: Pick<ChartStitch, "id" | "stitch">, side: Side): string {
  if (side === "right-side" || !stitch.wrongSide) return stitch.abbr;
  const known = stitch === stitchLibrary[id] ? WRONG_SIDE_ABBR[id] : undefined;
  return known ?? `${stitch.abbr} (wrong side)`;
}

interface Run {
  abbr: string;
  yarn?: string;
  count: number;
}

function runs(stitches: ChartStitch[], side: Side, yarnName: ((id: string) => string) | undefined): Run[] {
  const list: Run[] = [];
  for (const s of stitches) {
    const abbr = abbreviation(s, side);
    const yarn = yarnName?.(s.yarn);
    const last = list.at(-1);
    if (last && last.abbr === abbr && last.yarn === yarn) last.count++;
    else list.push({ abbr, yarn, count: 1 });
  }
  return list;
}

function sayRun({ abbr, yarn, count }: Run, plain: string | undefined): string {
  if (abbr === plain) return `${count} ${yarn}`;
  const plainStitch = /^([kp])( tbl)?$/.exec(abbr);
  let text = abbr;
  if (plainStitch) text = `${plainStitch[1]}${count}${plainStitch[2] ?? ""}`;
  else if (abbr === "sl" || abbr === "bo") text = `${abbr} ${count}`;
  else if (count > 1) text = `${abbr} ${count} times`;
  return yarn ? `${text} ${yarn}` : text;
}

/** The shortest sequence that a row is made of, such as 1 navy, 1 cream out of a repeat of 18 stitches. */
function shortest(stitches: ChartStitch[]): ChartStitch[] {
  const same = (a: ChartStitch, b: ChartStitch) => a.id === b.id && a.yarn === b.yarn;
  // Stitches that are all the same stay together: "k6" says more than "k1; repeat".
  if (stitches.every((s) => same(s, stitches[0]!))) return stitches;
  const length = stitches.findIndex((_, n) => n > 0 && stitches.length % n === 0 && stitches.every((s, i) => same(s, stitches[i % n]!)));
  return length < 0 ? stitches : stitches.slice(0, length);
}

/**
 * One chart row in words, in the order it is knitted: right to left on the right side,
 * left to right and with wrong-side stitches on the wrong side. `stitches` is the width at the start of that row.
 */
export function writtenRow(pattern: AnyPattern, chart: Chart, row: number, side: Side, stitches?: number): string {
  const [from, to] = chart.repeat ?? [1, Infinity];
  const all = rowStitches(pattern, chart, row).filter((s) => s.id !== "none");
  const inOrder = side === "right-side" ? all.toReversed() : all;
  const isLeft = (s: ChartStitch) => s.column < from;
  const isRight = (s: ChartStitch) => s.column > to;
  const [isFirst, isLast] = side === "right-side" ? [isRight, isLeft] : [isLeft, isRight];

  const colour = isColourwork(pattern, chart);
  const yarnName = colour ? (id: string) => pattern.yarns.find((y) => y.id === id)!.colour.name.toLowerCase() : undefined;
  // In plain colourwork only the colours are worth reading out.
  const plain = colour && all.every((s) => s.id === "k") ? (side === "right-side" ? "k" : "p") : undefined;
  const prefix = plain === "p" ? "Purl: " : "";
  const repeat = inOrder.filter((s) => !isLeft(s) && !isRight(s));
  const sequence = shortest(repeat);
  const across = stitches === undefined ? undefined : repeatsAcross(measureChart(chart, libraryFor(pattern))[row - 1]!, stitches) || undefined;
  const times = across && across * (repeat.length / sequence.length);

  const groups = [inOrder.filter(isFirst), sequence, inOrder.filter(isLast)].map((g) => runs(g, side, yarnName));
  const [first, middle, last] = groups as [Run[], Run[], Run[]];

  const whole = runs(inOrder, side, yarnName);
  if (whole.length === 1) {
    if (plain) return `${prefix}all ${whole[0]!.yarn}`;
    if (times !== undefined) {
      const count = [first, last].flat().reduce((n, r) => n + r.count, 0) + times * (middle[0]?.count ?? 0);
      return sayRun({ ...whole[0]!, count }, plain);
    }
    return `${whole[0]!.abbr}${whole[0]!.yarn ? ` ${whole[0]!.yarn}` : ""} to the end`;
  }

  const say = (list: Run[]) => list.map((r) => sayRun(r, plain)).join(", ");
  const said: string[] = [];
  if (first.length) said.push(say(first));
  if (middle.length) said.push(times === undefined ? `*${say(middle)}; repeat from *` : times === 1 ? say(middle) : `[${say(middle)}] ${times} times`);
  if (last.length) said.push(times === undefined ? `end ${say(last)}` : say(last));
  return prefix + said.join(", ");
}

/** The pattern with the colours the user really knits with. */
export function withProjectYarns(pattern: ResolvedPattern, project: Project): ResolvedPattern {
  return {
    ...pattern,
    yarns: pattern.yarns.map((yarn) => {
      const own = project.yarns?.find((y) => y.for === yarn.id);
      // "12 Dusty green" reads as a count in a written row, so drop the shade number.
      const shade = own?.shade?.replace(/^[^\p{L}]+/u, "");
      return { ...yarn, colour: { name: shade || yarn.colour.name, hex: own?.hex ?? yarn.colour.hex } };
    }),
  };
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** --band is dark and --on-band is light in both themes; pick the one that stands out most. */
export function inkOn(hex: string): string {
  const l = luminance(hex) + 0.05;
  return l / 0.073 > 0.835 / l ? "var(--band)" : "var(--on-band)";
}
