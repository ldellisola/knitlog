import { describe, expect, it } from "vitest";
import { guideRow, listSteps, nextStep, resolvePattern } from "../src/index.ts";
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
