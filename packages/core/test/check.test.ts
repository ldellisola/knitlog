import { describe, expect, it } from "vitest";
import { checkPattern, checkProject, formatProblem, stitchCounts, type Pattern } from "../src/index.ts";
import { scarf, scarfProject, sweater } from "./fixtures.ts";

const problems = (pattern: Pattern, edit: (p: any) => void = () => {}) => {
  edit(pattern);
  return checkPattern(pattern).map(formatProblem);
};

describe("checkPattern", () => {
  it("accepts good patterns", () => {
    expect(problems(scarf())).toEqual([]);
    expect(problems(sweater())).toEqual([]);
  });

  const broken: [string, () => Pattern, (p: any) => void, string][] = [
    ["an unknown field", sweater, (p) => (p.yarns[0].brand = "X"), '/yarns/0: unknown field "brand"'],
    ["another schema version", sweater, (p) => (p.schemaVersion = "0.2"), '/schemaVersion: must be "0.1"'],
    ["a short size array", sweater, (p) => (p.parts[0].steps[0].stitchCount = [40]), "/parts/0/steps/0/stitchCount: has 1 values for 2 sizes"],
    ["a missing text value", sweater, (p) => (p.parts[0].steps[1].text = "Work {x}."), "body/chart: the text uses {x}, but there is no such value"],
    ["a value missing for one size", sweater, (p) => (p.parts[0].steps[0].values.n[1] = null), "body/cast-on: {n} is missing for some sizes"],
    ["an unknown chart", sweater, (p) => (p.parts[0].steps[1].work[0].chart = "nope"), 'body/chart: unknown chart "nope"'],
    ["a symbol outside the legend", sweater, (p) => (p.charts[0].rows[0] = "z..."), 'chart dots: row 2: "z" is not in the legend'],
    ["parts out of order", sweater, (p) => p.parts.reverse(), 'yoke: startsFrom "body", which is not an earlier part'],
    ["wrong increases in one size", sweater, (p) => (p.parts[1].steps[1].repeat.times = [2, 3]), "L sleeve/increase: 12 + 6 = 18 sts, but stitchCount says 20"],
    ["a wrong total in every size", sweater, (p) => (p.parts[0].steps[2].change = -6), "L body/armholes: 48 - 6 = 42 sts, but stitchCount says 40"],
    ["a chart that does not fit", sweater, (p) => (p.parts[0].steps[0].stitchCount = [42, 48]), 'S body/chart: 42 sts do not fit "dots", which needs a multiple of 4'],
    ["shaping past the last row", sweater, (p) => (p.parts[2].steps[0].rows = [7, 10]), "S yoke/raglan: shaping continues to row 8, but the step has 7"],
    ["lace that loses a stitch", scarf, (p) => (p.charts[0].rows[3] = "oR.L.."), 'Narrow, Wide scarf/main: "lace" cannot be repeated: its repeat starts with 7 sts and ends with 6'],
    ["a cable that is cut short", scarf, (p) => (p.charts[1].rows[5] = "-FFF--"), 'chart cable: row 1: "F" (Cable 4 front) must fill 4 cells'],
    ["panels that do not add up", scarf, (p) => (p.parts[0].steps[2].work[0].panels[0].stitches = 5), "Narrow scarf/main: the panels cover 27 sts, but there are 26"],
    ["a wrong cast-on", sweater, (p) => (p.parts[1].steps[0].stitchCount = 13), "S sleeve/increase: 13 + 4 = 17 sts, but stitchCount says 16"],
    ["an absurd count", sweater, (p) => (p.parts[2].steps[0].shaping[0].times = 1e9), "/parts/2/steps/0/shaping/0/times: must be <= 10000"],
    ["a loop that is not last", sweater, (p) => (p.parts[2].steps[0].work[1].loop = true), "S, L yoke/raglan: only the last item in work can loop"],
    ["patterns after panels", scarf, (p) => (p.parts[0].steps[2].work = [{ panels: p.parts[0].steps[2].work[0].panels }, { stitchPattern: "garter" }]), "Narrow, Wide scarf/main: only the last item in work can have panels"],
    [
      "a repeat that is marked one column off",
      scarf,
      (p) => (p.charts[0] = { ...p.charts[0], rows: ["......", "R.o...", "......"], repeat: [2, 4] }),
      "chart lace: in the repeat, row 2 uses 2 sts, but row 1 makes 3. Check the first and last column of the repeat",
    ],
    ["a value missing in a stitch pattern", sweater, (p) => (p.stitchPatterns[0].rows = ["Knit {n}"]), "stitch pattern plain: the text uses {n}, but there is no such value"],
    ["a value where none can be filled in", sweater, (p) => (p.parts[0].notes = "Cast on {n}."), "body notes: {n} cannot be filled in here, only in steps, shaping and stitch patterns"],
    ["a name that every object has", sweater, (p) => (p.parts[0].steps[1].text = "Work {constructor}."), "body/chart: the text uses {constructor}, but there is no such value"],
    ["a stitch that every object has", sweater, (p) => (p.charts[0].legend["."] = { stitch: "constructor" }), 'chart dots: row 1: unknown stitch "constructor"'],
    [
      "a pattern that continues nothing",
      sweater,
      (p) => (p.parts[2].steps[0].work[2].continues = true),
      'yoke/raglan: "plain" continues, but no earlier step of this part uses it',
    ],
  ];
  it.each(broken)("reports %s", (_, make, edit, expected) => {
    expect(problems(make(), edit)).toContain(expected);
  });

  it("counts decreases inside a chart", () => {
    const pattern = scarf();
    pattern.charts!.push({ id: "point", legend: { ".": {}, R: { stitch: "k2tog" }, _: { stitch: "none" } }, rows: ["_..", "_R."] });
    pattern.parts[0]!.steps = [
      { id: "cast-on", text: "Cast on.", stitchCount: [6, 12] },
      { id: "decrease", text: "Work the chart.", work: [{ chart: "point" }], stitchCount: [4, 8] },
    ];
    expect(problems(pattern)).toEqual([]);
  });

  /** Casts on and works one step, with a chart that goes from 4 to 8 sts at its edges: "o" is a yarn over. */
  const oneStep = (castOn: number, main: object, chart: object = {}): Pattern => {
    const pattern = scarf();
    pattern.sizes = ["One"];
    pattern.charts = [{ id: "grow", legend: { ".": {}, o: { stitch: "yo" }, _: { stitch: "none" } }, rows: ["........", "o......o", "_......_", "_o....o_"], repeat: [4, 5], ...chart }];
    pattern.parts[0]!.steps = [{ id: "cast-on", text: "Cast on.", stitchCount: castOn }, { id: "main", text: "Knit.", ...main }];
    return pattern;
  };

  it("counts a chart that grows every time it is worked", () => {
    expect(problems(oneStep(4, { work: [{ chart: "grow", times: 3 }], stitchCount: 16 }))).toEqual([]);
    expect(problems(oneStep(4, { rows: 9, work: [{ chart: "grow", loop: true }], stitchCount: 14 }))).toEqual([]);
    expect(problems(oneStep(4, { work: [{ chart: "grow", times: 3 }], stitchCount: 8 }))).toEqual(["One scarf/main: 4 + 12 = 16 sts, but stitchCount says 8"]);
    expect(problems(oneStep(6, { work: [{ chart: "grow", times: 2 }] }, { repeat: [3, 5] }))).toEqual([
      'One scarf/main: 6 sts do not fit "grow", which needs a multiple of 3 plus 1',
    ]);
    expect(problems(oneStep(4, { work: [{ chart: "grow", times: 2 }] }, { repeat: [3, 5] }))).toEqual([
      'One scarf/main: "grow" cannot be repeated: its 4 sts become 8, and it needs a multiple of 3 plus 1',
    ]);
  });

  it("counts charts that grow in panels", () => {
    const panels = [{ stitchPattern: "garter", stitches: 3 }, { chart: "grow", stitches: 4 }, { stitchPattern: "garter", stitches: 1 }, { chart: "grow", stitches: 4 }];
    expect(problems(oneStep(12, { rows: 4, work: [{ panels }], stitchCount: 20 }))).toEqual([]);
    expect(problems(oneStep(12, { rows: 6, work: [{ panels }], stitchCount: 24 }))).toEqual([]);
  });

  it("lets shaping on the first row come before or after the pattern", () => {
    const work = [{ chart: "grow", loop: true }];
    const flat = { rows: ["...."], repeat: [1, 4] };
    for (const castOn of [40, 42])
      expect(problems(oneStep(castOn, { rows: 4, work, shaping: [{ text: "Decrease", start: 1, every: 2, times: 2, change: -2 }] }, flat))).toEqual([]);
    expect(problems(oneStep(41, { rows: 4, work }, flat))).toEqual(['One scarf/main: 41 sts do not fit "grow", which needs a multiple of 4']);
  });

  it("lets panels cover the stitches before or after a decrease on row 1", () => {
    const gusset = (sole: number) => ({
      rows: 4,
      work: [{ panels: [{ stitchPattern: "garter", stitches: sole }, { stitchPattern: "garter", stitches: 20 }] }],
      shaping: [{ text: "Decrease", start: 1, every: 2, times: 2, change: -2 }],
    });
    expect(problems(oneStep(72, gusset(52)))).toEqual([]);
    expect(problems(oneStep(72, gusset(50)))).toEqual([]);
    expect(problems(oneStep(72, gusset(51)))).toEqual(["One scarf/main: the panels cover 71 sts, but there are 72"]);
  });

  it("accepts an empty list of measurements", () => expect(problems(sweater(), (p) => (p.measurements = []))).toEqual([]));

  it("accepts a value that is missing for a size without the stitch pattern", () => {
    const heel = (sizes?: string[]) => (p: any) => {
      p.stitchPatterns.push({ id: "heel", name: "Heel", rows: ["K{n}, turn"], values: { n: [null, 9] } });
      p.parts[0].steps[1].work = [{ stitchPattern: "heel", sizes }];
    };
    expect(problems(sweater(), heel(["L"]))).toEqual([]);
    expect(problems(sweater(), heel(["S", "L"]))).toEqual(["stitch pattern heel: {n} is missing for some sizes"]);
  });
});

it("works out the stitches after each step", () => {
  const pattern = sweater();
  delete pattern.parts[0]!.steps[2]!.stitchCount;
  expect(Object.fromEntries(stitchCounts(pattern, "L"))).toEqual({
    "body/cast-on": undefined, // nothing to work it out from
    "body/chart": 48,
    "body/armholes": 40,
    "sleeve/cast-on": undefined,
    "sleeve/increase": 20,
    "yoke/raglan": 40,
  });
});

describe("checkProject", () => {
  const check = (edit: (p: any) => void) => {
    const project = scarfProject();
    edit(project);
    return checkProject(scarf(), project).map(formatProblem);
  };

  it("accepts the example", () => expect(check(() => {})).toEqual([]));

  it("warns when an override breaks the stitch count", () => {
    expect(check((p) => p.overrides.push({ part: "scarf", step: "cast-on", field: "stitchCount", value: 40 }))).toContain(
      "Wide scarf/main: the panels cover 38 sts, but there are 40",
    );
  });

  it("reports overrides and progress that point nowhere", () => {
    expect(check((p) => p.overrides.push({ part: "scarf", step: "cast-on", field: "length.cm", value: 4 }))).toEqual([
      "overrides: cannot set length.cm on scarf/cast-on to 4",
    ]);
    for (const value of [1e9, 2.5, -1])
      expect(check((p) => p.overrides.push({ part: "scarf", step: "cast-on", field: "rows", value }))).toEqual([`overrides: cannot set rows on scarf/cast-on to ${value}`]);
    expect(check((p) => (p.progress["scarf#2/main"] = { row: 1 }))).toEqual(["progress: there is no step scarf#2/main"]);
  });
});
