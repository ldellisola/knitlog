import { readFileSync } from "node:fs";
import type { Pattern } from "@knitlog/core";
import { expect, test } from "@playwright/test";
import { asFile, EXAMPLE, importFile } from "./helpers.ts";

test("a broken file says what is wrong, for the owner and for Claude", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const pattern: Pattern = { ...JSON.parse(readFileSync(EXAMPLE, "utf8")), id: "broken-scarf", name: "Broken scarf" };
  pattern.parts[0]!.steps[0]!.stitchCount = [26, 40];

  await importFile(page, asFile(pattern));
  await expect(page.getByRole("heading", { name: /^Not imported/ })).toBeVisible();
  await expect(page.getByText("Wide scarf/main: the panels cover 38 sts, but there are 40")).toBeVisible();
  await page.getByRole("button", { name: "Copy problems for Claude" }).click();
  await expect(page.getByText(/^Copied\./)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("the panels cover 38 sts, but there are 40");

  await importFile(page, { ...asFile(null), buffer: Buffer.from('{ "name": "Half a file"') });
  await expect(page.getByText("This is not complete JSON")).toBeVisible();
  await expect(page.getByRole("link", { name: /Broken scarf/ })).toBeHidden();
});
