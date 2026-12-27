import { describe, expect, it } from "vitest";
import { carriedOver, guideRow, listSteps, nextStep, resolvePattern, type Pattern, type StepProgress, type Work } from "../src/index.ts";
import { scarf, scarfProject, sweater } from "./fixtures.ts";

const step = (pattern: ReturnType<typeof resolvePattern>, key: string) => listSteps(pattern).find((s) => s.key === key)!.step;

describe("resolvePattern", () => {
  it("fills in the chosen size and leaves the original alone", () => {
    const original = sweater();
    const small = resolvePattern(original, "S");
    expect(step(small, "body#1/cast-on").text).toBe("Cast on 40 sts.");
    expect(step(small, "yoke#1/raglan").work).toHaveLength(2);
    expect(step(resolvePattern(original, "L"), "yoke#1/raglan").work).toHaveLength(3);
    expect(original).toEqual(sweater());
  });

  it("applies overrides", () => {
    const main = step(resolvePattern(scarf(), "Wide", scarfProject().overrides), "scarf#1/main");
    expect(main.length).toEqual({ cm: 180, from: "part" });
    expect(main.text).toContain("180 cm");
  });

  it("works out the rows of a step from its charts", () => {
    expect(step(resolvePattern(sweater(), "S"), "body#1/chart").rows).toBe(4);
  });

  it("leaves out patterns that do not apply to a size", () => {
    const pattern = sweater();
    pattern.parts[0]!.steps[1]!.work = [{ stitchPattern: "plain", times: [null, 3] }, { chart: "dots" }];
    expect(step(resolvePattern(pattern, "S"), "body#1/chart")).toMatchObject({ rows: 2, work: [{ chart: "dots" }] });
    expect(step(resolvePattern(pattern, "L"), "body#1/chart").rows).toBe(5);
  });

  it("fills in the rows of a stitch pattern", () => {
    const pattern = sweater();
    pattern.stitchPatterns!.push({ id: "heel", name: "Heel", rows: ["K{n}, turn"], values: { n: [7, 9] } });
    expect(resolvePattern(pattern, "L").stitchPatterns.at(-1)!.rows).toEqual(["K9, turn"]);
  });

  it("rejects an unknown size", () => expect(() => resolvePattern(sweater(), "XS")).toThrow('no size "XS"'));
});

describe("guideRow", () => {
  it("combines the chart and the shaping of a round", () => {
    const pattern = resolvePattern(sweater(), "L");
    const raglan = step(pattern, "yoke#1/raglan");
    expect(guideRow(pattern, raglan, 4)).toEqual({
      row: 4,
      patterns: [{ chart: "dots", row: 1, of: 2, side: "right-side" }],
      shaping: [{ text: "Raglan decrease", change: -8, time: 2, of: 5 }],
    });
    expect(guideRow(pattern, raglan, 7)).toMatchObject({ patterns: [{ stitchPattern: "plain" }], shaping: [] });
  });

  it("lets panels repeat on their own cycle, turning when flat", () => {
    const pattern = resolvePattern(scarf(), "Wide");
    const { patterns } = guideRow(pattern, step(pattern, "scarf#1/main"), 8);
    expect(patterns.map((p) => [p.chart ?? p.stitchPattern, p.row, p.stitches])).toEqual([
      ["garter", 1, 4],
      ["lace", 4, 24],
      ["cable", 2, 6],
      ["garter", 1, 4],
    ]);
    expect(patterns.every((p) => p.side === "wrong-side")).toBe(true);
  });

  it("shows the width of a panel only while it is known", () => {
    const pattern = scarf();
    pattern.charts![1] = { id: "cable", legend: { ".": {}, o: { stitch: "yo" }, _: { stitch: "none" } }, rows: ["o....o", "_...._"], repeat: [3, 4] };
    const main = pattern.parts[0]!.steps[2]!;
    main.work![0]!.panels![2]!.stitches = 4;
    const widths = (row: number) => {
      const resolved = resolvePattern(pattern, "Wide");
      return guideRow(resolved, step(resolved, "scarf#1/main"), row).patterns.map((p) => p.stitches);
    };
    expect([1, 3, 6].map((row) => widths(row)[2])).toEqual([4, 6, 8]);
    main.shaping = [{ text: "Decrease", start: 2, times: 1, change: -2 }];
    expect(widths(2)[0]).toBe(4);
    expect(widths(3)[0]).toBeUndefined();
  });
});

describe("sides when knitting flat", () => {
  const sides = (work: Work[], firstRow?: "wrong-side", ofStep?: "right-side") => {
    const pattern = scarf();
    pattern.stitchPatterns = [{ id: "edge", name: "Edge", rows: ["Knit"] }];
    if (firstRow) pattern.charts![0]!.firstRow = firstRow;
    pattern.parts[0]!.steps = [{ id: "main", text: "Knit.", work, firstRow: ofStep }];
    const resolved = resolvePattern(pattern, "Wide");
    const main = step(resolved, "scarf#1/main");
    return Array.from({ length: main.rows! }, (_, i) => guideRow(resolved, main, i + 1).patterns[0]!.side[0]).join("");
  };

  it("keeps turning from one pattern to the next", () => {
    expect(sides([{ stitchPattern: "edge", times: 3 }, { stitchPattern: "edge", times: 2 }])).toBe("rwrwr");
  });
  it("starts so that the chart is the right way round", () => {
    expect(sides([{ stitchPattern: "edge", times: 3 }, { chart: "lace" }])).toBe("wrwrwrw");
    expect(sides([{ stitchPattern: "edge", times: 3 }, { chart: "lace" }], "wrong-side")).toBe("rwrwrwr");
  });
  it("starts as the step says before anything else", () => {
    expect(sides([{ chart: "lace" }], "wrong-side", "right-side")).toBe("rwrw");
  });
});

describe("a pattern that continues", () => {
  const next = (progress: Record<string, StepProgress>, edit: (p: Pattern) => void = () => {}) => {
    const pattern = scarf();
    const lace: Work[] = [{ chart: "lace", loop: true, continues: true }];
    pattern.parts[0]!.steps = [
      { id: "a", text: "Knit.", rows: 7, work: [{ chart: "lace", loop: true }] },
      { id: "b", text: "Place a marker." },
      { id: "c", text: "Continue in pattern.", rows: 6, work: lace },
      { id: "d", text: "Continue in pattern.", rows: 4, work: lace },
    ];
    edit(pattern);
    const resolved = resolvePattern(pattern, "Wide");
    return ["c", "d"].map((id) => {
      const ref = listSteps(resolved).find((s) => s.step.id === id)!;
      const [row] = guideRow(resolved, ref.step, 1, carriedOver(resolved, ref, progress)).patterns;
      return `${row!.row} ${row!.side}${row!.uncounted ? " uncounted" : ""}`;
    });
  };

  it("starts after the last row worked, on the other side", () => {
    // 5 rows of 4: stopped on row 1, right side. Then 6 more, or as many as the step has.
    expect(next({ "scarf#1/a": { row: 5, done: true }, "scarf#1/c": { row: 6 } })).toEqual(["2 wrong-side", "4 wrong-side"]);
    expect(next({ "scarf#1/a": { done: true }, "scarf#1/c": { done: true } })).toEqual(["4 wrong-side", "2 wrong-side"]);
  });
  it("starts on the right side after knitting in the round", () => {
    expect(next({ "scarf#1/a": { row: 5 } }, (p) => (p.parts[0]!.steps[0]!.worked = "round"))[0]).toBe("2 right-side");
  });
  it("says when nobody counted the rows", () => {
    expect(next({ "scarf#1/a": { done: true } }, (p) => (p.parts[0]!.steps[0]! = { id: "a", text: "Knit.", length: { cm: 9, from: "step" }, work: [{ chart: "lace", loop: true }] }))[0]).toBe(
      "1 right-side uncounted",
    );
  });
});

describe("steps", () => {
  it("lists parts made twice, and finds the next one", () => {
    const pattern = resolvePattern(sweater(), "S");
    const keys = listSteps(pattern).map((s) => s.key);
    expect(keys.filter((k) => k.startsWith("sleeve"))).toEqual(["sleeve#1/cast-on", "sleeve#1/increase", "sleeve#2/cast-on", "sleeve#2/increase"]);
    const done = Object.fromEntries(keys.map((k) => [k, { done: true }]));
    expect(nextStep(pattern, { ...done, "sleeve#2/increase": { count: 1 } })?.key).toBe("sleeve#2/increase");
    expect(nextStep(pattern, done)).toBeUndefined();
  });
});
