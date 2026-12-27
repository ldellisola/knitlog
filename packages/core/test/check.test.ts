import { describe, expect, it } from "vitest";
import { checkPattern, checkProject, formatProblem, type Pattern } from "../src/index.ts";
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
    ["lace that loses a stitch", scarf, (p) => (p.charts[0].rows[3] = "oR.L.."), "chart lace: row 1 uses 7 sts, but the last row makes 6, so it cannot be repeated"],
    ["a cable that is cut short", scarf, (p) => (p.charts[1].rows[5] = "-FFF--"), 'chart cable: row 1: "F" (Cable 4 front) must fill 4 cells'],
    ["panels that do not add up", scarf, (p) => (p.parts[0].steps[2].work[0].panels[0].stitches = 5), "Narrow scarf/main: the panels cover 27 sts, but there are 26"],
    ["a wrong cast-on", sweater, (p) => (p.parts[1].steps[0].stitchCount = 13), "S sleeve/increase: 13 + 4 = 17 sts, but stitchCount says 16"],
    ["a loop that is not last", sweater, (p) => (p.parts[2].steps[0].work[1].loop = true), "S, L yoke/raglan: only the last item in work can loop"],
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
    expect(check((p) => (p.progress["scarf#2/main"] = { row: 1 }))).toEqual(["progress: there is no step scarf#2/main"]);
  });
});
