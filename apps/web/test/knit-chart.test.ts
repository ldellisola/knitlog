import { describe, expect, it } from "vitest";
import { checkPattern, resolvePattern, stitchLibrary, type Chart, type Pattern } from "@knitlog/core";
import { abbreviation, copiesToDraw, rowStitches, widestPanel, withProjectYarns, writtenRow } from "../src/knit/chart.ts";
import { crossing } from "../src/knit/StitchSymbol.tsx";
import { scarf, yoke, yokeProject } from "./knit-fixtures.ts";

const chart = (extra: Partial<Chart>): Chart => ({ id: "t", legend: {}, rows: [""], ...extra });
const lace = scarf.charts![0]!;
const cable = scarf.charts![1]!;
const RS = "right-side";
const WS = "wrong-side";

describe("copiesToDraw", () => {
  const plain = { ".": { stitch: "k" }, R: { stitch: "k2tog" }, _: { stitch: "none" } };

  it("draws neighbouring repeats, fewer when the repeat is wide", () => {
    expect(copiesToDraw(scarf, chart({ legend: plain, rows: ["......"] }))).toBe(3);
    expect(copiesToDraw(scarf, chart({ legend: plain, rows: [".".repeat(18)] }))).toBe(2);
    expect(copiesToDraw(scarf, chart({ legend: plain, rows: [".".repeat(18)], repeat: [2, 7] }))).toBe(3);
  });

  it("never draws more repeats than are knitted", () => {
    expect(copiesToDraw(scarf, cable, 1, 6)).toBe(1);
    expect(copiesToDraw(scarf, lace, 1, 12)).toBe(2);
    expect(copiesToDraw(scarf, lace, 1, 24)).toBe(3);
  });

  it("draws a wedge once", () => {
    expect(copiesToDraw(scarf, chart({ legend: plain, rows: ["_...", "_R.."] }))).toBe(1);
  });

  it("knows the width of a chart that is only used in panels", () => {
    const wide = resolvePattern(scarf, "Wide");
    expect([lace, cable].map((c) => widestPanel(wide, c))).toEqual([24, 6]);
    expect(widestPanel(resolvePattern(yoke, yoke.sizes[0]!), yoke.charts![0]!)).toBeUndefined();
  });
});

describe("writtenRow", () => {
  it("reads right-side rows right to left", () => {
    expect(writtenRow(scarf, lace, 1, RS)).toBe("*k1, yo, ssk, k1, k2tog, yo; repeat from *");
    expect(writtenRow(scarf, lace, 1, RS, 24)).toBe("[k1, yo, ssk, k1, k2tog, yo] 4 times");
  });

  it("reads wrong-side rows left to right, with the stitches as worked from the wrong side", () => {
    const lop = chart({ legend: { ".": { stitch: "k" }, "-": { stitch: "p" }, R: { stitch: "k2tog" }, L: { stitch: "ssk" }, o: { stitch: "yo" } }, rows: ["..-oRL"] });
    expect(writtenRow(scarf, lop, 1, RS, 7)).toBe("ssk, k2tog, yo, p1, k2");
    expect(writtenRow(scarf, lop, 1, WS, 7)).toBe("p2, k1, yo, p2tog, ssp");
    const more = chart({ legend: { r: { stitch: "m1r" }, l: { stitch: "m1l" }, c: { stitch: "cdd" } }, rows: ["rcl"] });
    expect(writtenRow(scarf, more, 1, WS)).toBe("*m1rp, cdd (wrong side), m1lp; repeat from *");
  });

  it("counts a cable once and turns its purl borders into knits on the way back", () => {
    expect(writtenRow(scarf, cable, 1, RS, 6)).toBe("p1, c4f, p1");
    expect(writtenRow(scarf, cable, 2, WS, 6)).toBe("k1, p4, k1");
  });

  it("puts the edge stitches of a repeat first and last for the direction", () => {
    const edged = chart({ legend: { ".": { stitch: "k" }, "-": { stitch: "p" }, o: { stitch: "sl" } }, rows: ["o.--."], repeat: [2, 4] });
    expect(writtenRow(scarf, edged, 1, RS)).toBe("k1, *p2, k1; repeat from *, end sl 1");
    expect(writtenRow(scarf, edged, 1, WS)).toBe("sl wyif, *p1, k2; repeat from *, end p1");
    expect(writtenRow(scarf, edged, 1, RS, 8)).toBe("k1, [p2, k1] 2 times, sl 1");
  });

  it("says the shortest sequence that repeats", () => {
    const legend = { ".": {}, x: { yarn: yoke.yarns[1]!.id } };
    const [one, two] = yoke.yarns.map((y) => y.colour.name.toLowerCase());
    const say = (row: string, extra: Partial<Chart> = {}, stitches?: number) => writtenRow(yoke, chart({ legend, rows: [row], ...extra }), 1, RS, stitches);
    expect(say("x.".repeat(9))).toBe(`*1 ${one}, 1 ${two}; repeat from *`);
    expect(say("x.".repeat(9), {}, 36)).toBe(`[1 ${one}, 1 ${two}] 18 times`);
    expect(say(".xxx..")).toBe(`*2 ${one}, 3 ${two}, 1 ${one}; repeat from *`);
    expect(say("x.x.x")).toBe(`*1 ${two}, 1 ${one}, 1 ${two}, 1 ${one}, 1 ${two}; repeat from *`);
    expect(say("xx.x.x.", { repeat: [2, 7] })).toBe(`*1 ${one}, 1 ${two}; repeat from *, end 1 ${two}`);
  });

  it("sums up a row with only one kind of stitch", () => {
    expect(writtenRow(scarf, lace, 2, WS, 24)).toBe("p24");
    expect(writtenRow(scarf, lace, 2, WS)).toBe("p to the end");
    expect(writtenRow(yoke, yoke.charts![0]!, 1, RS)).toBe("all navy");
  });

  it("names colours in colourwork, and says when they are purled", () => {
    const terns = { ...yoke.charts![0]!, repeat: undefined };
    expect(writtenRow(yoke, terns, 13, RS, 12)).toBe("[2 navy, 1 cream] 4 times");
    expect(writtenRow(yoke, terns, 13, WS, 12)).toBe("Purl: [1 cream, 2 navy] 4 times");
    const mixed = chart({ legend: { ".": {}, x: { yarn: "cream" }, R: { stitch: "k2tog", yarn: "cream" } }, rows: ["Rx.."] });
    expect(writtenRow(yoke, mixed, 1, RS, 5)).toBe("k2 navy, k1 cream, k2tog cream");
  });

  it("leaves out cells without a stitch and joins what is around them", () => {
    const gap = chart({ legend: { ".": { stitch: "k" }, " ": { stitch: "none" }, "-": { stitch: "p" } }, rows: [". .-"] });
    expect(writtenRow(scarf, gap, 1, RS, 3)).toBe("p1, k2");
  });

  it("does not guess the short form of a pattern's own stitch", () => {
    const own: Pattern = { ...scarf, stitches: { k: { name: "Odd", abbr: "odd", uses: 1, makes: 1, instructions: "x", wrongSide: "y" } } };
    const [stitch] = rowStitches(own, chart({ legend: { ".": {} }, rows: ["."] }), 1);
    expect(abbreviation(stitch!, WS)).toBe("odd (wrong side)");
  });
});

it("uses the yarn the project is knitted with", () => {
  const { yarns } = withProjectYarns(resolvePattern(yoke, "S"), yokeProject);
  expect(yarns.map((y) => y.colour)).toEqual([yoke.yarns[0]!.colour, { name: "Buttermilk", hex: "#F3E3B8" }, yoke.yarns[2]!.colour]);
});

it("draws cables crossing the way their instructions say", () => {
  const at = (id: string, stitch = stitchLibrary[id]!) => crossing({ id, stitch, width: stitch.width ?? 1, yarn: "", column: 1, named: true });
  expect(at("c4f")).toEqual({ front: "left", held: 2 });
  expect(at("c6b")).toEqual({ front: "right", held: 3 });
  expect(at("rt")).toEqual({ front: "right", held: 1 });
  expect(at("kfb")).toBeUndefined();
  const own = { name: "2/1 cable", abbr: "c3b", uses: 3, makes: 3, width: 3, instructions: "Slip 1 to a cable needle and hold in back, knit 2, purl 1 from the cable needle." };
  expect(at("c3b", own)).toEqual({ front: "right", held: 1 });
});

it("has a valid test pattern", () => expect(checkPattern(yoke)).toEqual([]));
