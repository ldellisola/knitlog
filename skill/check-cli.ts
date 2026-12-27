// Source of knitlog-pattern/scripts/check.mjs. Run "node skill/build.mjs" after changing it.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkPattern, formatProblem, isWarning, libraryFor, resolvePattern, stitchCounts, type Chart, type Pattern, type ResolvedStep, type ResolvedWork } from "@knitlog/core";

// Node 18 lacks this, and core uses it.
Array.prototype.toReversed ??= function <T>(this: T[]): T[] {
  return [...this].reverse();
};

const USAGE = `Usage: node check.mjs pattern.json [--show] [--svg <folder>]

Checks a knitlog pattern. Exits 0 when it is good, 1 when there are problems, 2 when it cannot be run.
  --show          Print every size step by step, and every chart as a grid, to compare with the source
  --svg <folder>  Draw each chart as an SVG`;

function fail(message: string, code = 1): never {
  console.error(message);
  process.exit(code);
}

function options() {
  try {
    return parseArgs({ allowPositionals: true, options: { show: { type: "boolean" }, svg: { type: "string" }, help: { type: "boolean" } } });
  } catch (e) {
    fail(`${(e as Error).message}\n\n${USAGE}`, 2);
  }
}

function read(file: string): unknown {
  let text: string;
  try {
    text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  } catch (e) {
    fail(`Cannot read ${file}: ${(e as Error).message}`, 2);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    fail(`${file} is not valid JSON: ${(e as Error).message}\nCommon causes: a trailing comma, a comment, an unescaped quote or backslash, or a cut-off file.`);
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function describeWork(work: ResolvedWork): string {
  const one = (w: { chart?: string; stitchPattern?: string }) => (w.chart ? `chart ${w.chart}` : `${w.stitchPattern}`);
  const what = work.panels ? work.panels.map((p) => `${one(p)} (${p.stitches} sts)`).join(" | ") : one(work);
  return what + (work.continues ? ", continues" : "") + (work.loop ? ", repeated to the end of the step" : work.times === 1 ? "" : ` x ${work.times}`) + (work.fit === "anchored" ? `, anchored${work.anchor ? ` at ${work.anchor}` : ""}` : "");
}

function describeStep(step: ResolvedStep, unit: string, calculated: number | undefined): string[] {
  const count =
    step.stitchCount === undefined
      ? calculated === undefined ? "sts unknown" : `${calculated} sts (calculated)`
      : `${step.stitchCount} sts` + (calculated === undefined ? " (as stated, cannot be checked)" : calculated === step.stitchCount ? "" : ` stated, but ${calculated} calculated`);
  const facts = [
    step.rows !== undefined && plural(step.rows, unit),
    step.length && `until ${step.length.cm} cm from the start of the ${step.length.from}`,
    step.repeat && `${step.repeat.times} times, ${signed(step.repeat.change)} sts each`,
    step.change !== 0 && `${signed(step.change)} sts`,
    `-> ${count}`,
  ];
  return [
    `  ${step.id}: ${step.text}`,
    `    ${facts.filter(Boolean).join("; ")}`,
    ...(step.work.length ? [`    work: ${step.work.map(describeWork).join(", then ")}`] : []),
    ...step.shaping.map((s) => {
      const changes = s.events.map((e) => e.change);
      const each = changes.every((c) => c === changes[0]) ? `${signed(changes[0]!)} sts each` : `${changes.map(signed).join(", ")} sts`;
      return `    shaping: ${s.text}: ${plural(s.events.length, "time")}, ${each}, on ${unit} ${s.events.map((e) => e.row).join(", ")}`;
    }),
    ...(step.tip ? [`    tip: ${step.tip}`] : []),
  ];
}

function showSizes(pattern: Pattern): string {
  return pattern.sizes
    .map((size) => {
      const counts = stitchCounts(pattern, size);
      const lines = [`=== Size ${size} ===`];
      for (const part of resolvePattern(pattern, size).parts) {
        const from = part.startsFrom ? `, starts from ${part.startsFrom.join(" + ")}` : "";
        lines.push("", `${part.name} (${part.id})${part.make > 1 ? `, make ${part.make}` : ""}, worked ${part.worked === "round" ? "in the round" : "flat"}${from}`);
        for (const step of part.steps) lines.push(...describeStep(step, step.worked === "round" ? "round" : "row", counts.get(`${part.id}/${step.id}`)));
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

const legendYarn = (pattern: Pattern, id: string | undefined) => pattern.yarns.find((y) => y.id === (id ?? pattern.background)) ?? pattern.yarns[0]!;

function showChart(pattern: Pattern, chart: Chart): string {
  const library = libraryFor(pattern);
  const width = [...chart.rows[0]!].length;
  const columns = Array.from({ length: width }, (_, i) => i + 1);
  const margin = String(chart.rows.length).length;
  const ruler = (cell: (column: number) => string) => " ".repeat(margin + 2) + columns.map(cell).join("");
  const marks = [chart.repeat && `repeat: columns ${chart.repeat.join("-")}`, ...Object.entries(chart.anchors ?? {}).map(([name, at]) => `anchor ${name}: column ${at}`)];
  return [
    `=== Chart ${chart.id}: ${width} columns x ${chart.rows.length} rows ===`,
    ...marks.filter((m) => m !== undefined),
    ruler((c) => (c % 10 === 0 ? String((c / 10) % 10) : " ")).trimEnd(),
    ruler((c) => String(c % 10)),
    ...chart.rows.map((row, i) => `${String(chart.rows.length - i).padStart(margin)}  ${row}`),
    ...Object.entries(chart.legend).map(([symbol, { stitch, yarn }]) => `  ${symbol} = ${library[stitch ?? "k"]!.name}, ${legendYarn(pattern, yarn).colour.name}`),
  ].join("\n");
}

const escape = (text: string) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

function drawChart(pattern: Pattern, chart: Chart): string {
  const cell = 20;
  const rows = chart.rows.map((r) => [...r]);
  const width = rows[0]!.length * cell;
  const height = rows.length * cell;
  const text = (x: number, y: number, value: string | number, fill = "#000") =>
    `<text x="${x}" y="${y + 5}" font-size="13" font-family="monospace" text-anchor="middle" fill="${fill}">${escape(String(value))}</text>`;
  const line = (x1: number, y1: number, x2: number, y2: number, bold: boolean) =>
    `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#777" stroke-width="${bold ? 2 : 0.5}"/>`;
  const cells = rows.flatMap((row, y) =>
    row.map((symbol, x) => {
      const { stitch, yarn } = chart.legend[symbol]!;
      const hex = stitch === "none" ? "#BBBBBB" : legendYarn(pattern, yarn).colour.hex;
      const light = parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.6 + parseInt(hex.slice(5), 16) * 0.1 > 128;
      const letter = stitch && stitch !== "k" ? text((x + 0.5) * cell, (y + 0.5) * cell, symbol, light ? "#000" : "#FFF") : "";
      return `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="${hex}"/>${letter}`;
    }),
  );
  const [from, to] = chart.repeat ?? [1, rows[0]!.length];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width + 60}" height="${height + 60}" viewBox="-30 -30 ${width + 60} ${height + 60}">`,
    `<rect x="-30" y="-30" width="${width + 60}" height="${height + 60}" fill="#FFF"/>`,
    ...cells,
    ...rows[0]!.map((_, x) => line(x * cell, 0, x * cell, height, x % 5 === 0) + text((x + 0.5) * cell, height + 14, (x + 1) % 5 ? "" : x + 1)),
    ...rows.map((_, y) => line(0, y * cell, width, y * cell, (rows.length - y) % 5 === 0) + text(width + 15, (y + 0.5) * cell, rows.length - y)),
    `<rect x="${(from - 1) * cell}" y="0" width="${(to - from + 1) * cell}" height="${height}" fill="none" stroke="#D00" stroke-width="2"/>`,
    "</svg>",
  ].join("\n");
}

const { values, positionals } = options();
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (positionals.length !== 1) fail(USAGE, 2);

const file = positionals[0]!;
const input = read(file);
const problems = checkPattern(input);
for (const p of problems) console.log(formatProblem(p));
process.exitCode = problems.length ? 1 : 0;

// isWarning: only the numbers of some size are off, so the pattern can still be read.
if (problems.every(isWarning)) {
  const pattern = input as Pattern;
  if (values.show) console.log([...(problems.length ? [""] : []), showSizes(pattern), ...(pattern.charts ?? []).map((c) => showChart(pattern, c))].join("\n\n") + "\n");
  if (values.svg && pattern.charts) {
    mkdirSync(values.svg, { recursive: true });
    for (const chart of pattern.charts) {
      const path = join(values.svg, `${chart.id}.svg`);
      writeFileSync(path, drawChart(pattern, chart));
      console.log(`Drew ${path}`);
    }
  }
} else if (values.show || values.svg) console.log("\nFix these first: the pattern cannot be shown until they are gone.");

if (problems.length) console.log(`\n${plural(problems.length, "problem")} in ${file}.`);
else console.log(`${file} is good: no problems found.`);
