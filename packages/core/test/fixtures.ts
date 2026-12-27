import { readFileSync } from "node:fs";
import type { Pattern, Project } from "../src/index.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../examples/${name}`, import.meta.url), "utf8"));
export const scarf = (): Pattern => read("fjord-scarf.pattern.json");
export const scarfProject = (): Project => read("fjord-scarf.project.json");

/** A made-up mini sweater: two sizes, two sleeves, and charts and raglan shaping at the same time. */
export const sweater = (): Pattern => ({
  schemaVersion: "0.1",
  id: "mini",
  version: 1,
  name: "Mini sweater",
  kind: "sweater",
  sizes: ["S", "L"],
  needles: [{ id: "main", mm: 4 }],
  yarns: [
    { id: "navy", weight: "worsted", colour: { name: "Navy", hex: "#223355" } },
    { id: "cream", weight: "worsted", colour: { name: "Cream", hex: "#EEE6D5" } },
  ],
  stitchPatterns: [{ id: "plain", name: "Stockinette", rows: ["Knit"] }],
  charts: [
    { id: "dots", legend: { ".": {}, x: { yarn: "cream" } }, rows: ["x...", "..x."], anchors: { centre: 1 } },
    { id: "band", legend: { ".": {}, x: { yarn: "cream" } }, rows: ["..", "xx", ".."] },
  ],
  parts: [
    {
      id: "body",
      name: "Body",
      worked: "round",
      steps: [
        { id: "cast-on", text: "Cast on {n} sts.", values: { n: [40, 48] }, stitchCount: [40, 48] },
        { id: "chart", text: "Work dots.", work: [{ chart: "dots", times: 2 }] },
        { id: "armholes", text: "Bind off 4 sts at each side.", change: -8, stitchCount: [32, 40] },
      ],
    },
    {
      id: "sleeve",
      name: "Sleeve",
      make: 2,
      worked: "round",
      steps: [
        { id: "cast-on", text: "Cast on 12 sts.", stitchCount: 12 },
        { id: "increase", text: "Increase 2 sts every 3 cm.", repeat: { times: [2, 4], change: 2 }, stitchCount: [16, 20] },
      ],
    },
    {
      id: "yoke",
      name: "Yoke",
      worked: "round",
      startsFrom: ["body", "sleeve"],
      steps: [
        {
          id: "raglan",
          text: "Work the charts and decrease.",
          rows: [8, 10],
          work: [
            { chart: "band", sizes: ["L"] },
            { chart: "dots", fit: "anchored", anchor: "centre" },
            { stitchPattern: "plain", loop: true },
          ],
          shaping: [{ text: "Raglan decrease", start: 2, every: 2, times: [4, 5], change: -8 }],
          stitchCount: [32, 40],
        },
      ],
    },
  ],
});
