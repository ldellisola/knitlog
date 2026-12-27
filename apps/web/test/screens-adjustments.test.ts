import type { Step } from "@knitlog/core";
import { expect, test } from "vitest";
import { adjustables, setOverride } from "../src/screens/adjustments.ts";

const fields = (step: Partial<Step>, size = 0) => adjustables({ id: "s", text: "", ...step }, size).map((a) => a.fields);

test("a number in the text is linked only when it is the same in every size", () => {
  expect(fields({ rows: [10, 12], values: { rows: [10, 12], sts: [10, 14] } })).toEqual([["rows", "values.rows"], ["values.sts"]]);
});

test("numbers that could belong to several fields stay separate", () => {
  expect(fields({ rows: 4, repeat: { times: 4 }, values: { n: 4 } })).toEqual([["rows"], ["repeat.times"], ["values.n"]]);
});

test("shaping that does not happen in this size is left out", () => {
  const shaping = [{ text: "Decrease", start: 3, every: 2, times: [0, 5], change: -2 }];
  expect(fields({ shaping }, 0)).toEqual([]);
  expect(fields({ shaping }, 1)).toEqual([["shaping.0.start"], ["shaping.0.every"], ["shaping.0.times"], ["shaping.0.change"]]);
});

test("the pattern's own number is no adjustment, and changing one keeps the order", () => {
  const place = { part: "p", step: "s" };
  const item = adjustables({ id: "s", text: "", rows: 10 }, 0)[0]!;
  const other = { part: "p", step: "t", field: "rows", value: 1 };
  const set = setOverride([], place, item, 12);
  expect(setOverride([...set, other], place, item, 14)).toEqual([{ ...place, field: "rows", value: 14 }, other]);
  expect(setOverride(set, place, item, 10)).toEqual([]);
});
