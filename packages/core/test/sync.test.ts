import { describe, expect, it } from "vitest";
import { mergeProgress, mergeSettings, samePattern } from "../src/index.ts";
import { scarf, scarfProject } from "./fixtures.ts";

const t = (n: number) => new Date(n * 1000).toISOString();
const record = () => mergeSettings(undefined, { project: scarfProject(), at: t(10) });

describe("merging", () => {
  it("keeps the latest change per step, in any order", () => {
    const a = { "scarf#1/main": { row: 20, at: t(20) } };
    const b = { "scarf#1/main": { row: 15, at: t(15) }, "scarf#1/upper-border": { row: 1, at: t(15) } };
    const ab = mergeProgress(mergeProgress(record(), a), b);
    expect(ab).toEqual(mergeProgress(mergeProgress(record(), b), a));
    expect(ab.project.progress!["scarf#1/main"]).toEqual({ row: 20 });
    expect(ab.project.progress!["scarf#1/upper-border"]).toEqual({ row: 1 });
  });

  it("does not let settings overwrite progress, or older settings win", () => {
    const newer = mergeSettings(record(), { project: { ...scarfProject(), name: "Gift", progress: {} }, at: t(30) });
    expect(newer.project.name).toBe("Gift");
    expect(newer.project.progress).toEqual(scarfProject().progress);
    const old = mergeSettings(undefined, { project: scarfProject(), at: t(30), progressAt: { "scarf#1/main": t(20) } });
    expect(old.progressAt).toMatchObject({ "scarf#1/main": t(20), "scarf#1/cast-on": t(30) });
    expect(mergeSettings(newer, { project: scarfProject(), at: t(20) })).toBe(newer);
  });
});

it("compares patterns regardless of key order", () => {
  const { id, ...rest } = scarf();
  expect(samePattern(scarf(), { ...rest, id })).toBe(true);
  expect(samePattern(scarf(), { ...scarf(), name: "Other" })).toBe(false);
});
