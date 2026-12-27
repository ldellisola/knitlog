import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

// Runs the committed bundle from a copy outside the repo, as it runs for Claude.
let folder: string;
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "knitlog-skill-"));
  cpSync(fileURLToPath(new URL("knitlog-pattern", import.meta.url)), folder, { recursive: true });
});
afterAll(() => rmSync(folder, { recursive: true }));

const scarf = () => JSON.parse(readFileSync(join(folder, "references/fjord-scarf.pattern.json"), "utf8"));
const check = (content: unknown, ...args: string[]) => {
  writeFileSync(join(folder, "test.json"), typeof content === "string" ? content : JSON.stringify(content));
  const { status, stdout, stderr } = spawnSync("node", ["scripts/check.mjs", "test.json", ...args], { cwd: folder, encoding: "utf8" });
  return { status, output: stdout + stderr };
};

test("the committed files match the repo", () => {
  execFileSync("node", [fileURLToPath(new URL("build.mjs", import.meta.url)), "--check"]);
});

test("accepts the example", () => {
  expect(check(scarf())).toMatchObject({ status: 0, output: expect.stringContaining("no problems found") });
});

test("reports a wrong count for the size it concerns, and still shows the pattern", () => {
  const pattern = scarf();
  pattern.parts[0].steps[2].stitchCount = [26, 40];
  const { status, output } = check(pattern, "--show");
  expect(status).toBe(1);
  expect(output).toContain("Wide scarf/main: 38 + 0 = 38 sts, but stitchCount says 40");
  expect(output).toContain("-> 40 sts stated, but 38 calculated");
});

test("explains invalid JSON and invalid patterns", () => {
  expect(check('{"id": "x",}')).toMatchObject({ status: 1, output: expect.stringContaining("not valid JSON") });
  expect(check({}, "--show")).toMatchObject({ status: 1, output: expect.stringContaining("Fix these first") });
});

test("shows each size with running counts, and charts with row numbers", () => {
  const { output } = check(scarf(), "--show");
  const wide = output.slice(output.indexOf("=== Size Wide"), output.indexOf("=== Chart lace"));
  expect(wide).toContain("cast-on: Cast on 38 sts.\n    -> 38 sts (as stated, cannot be checked)");
  expect(wide).toContain("6 rows; -> 38 sts (calculated)");
  expect(output).toContain("2  ......\n1  oR.Lo.");
});

test("draws charts", () => {
  check(scarf(), "--svg", "drawn");
  expect(readFileSync(join(folder, "drawn/cable.svg"), "utf8")).toContain(">F</text>");
});
