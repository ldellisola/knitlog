import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { asFile, EXAMPLE, importFile, row, settle, stepDone } from "./helpers.ts";

test("the installed app opens where it was closed", async ({ page, context }) => {
  // What iOS sets for an app on the home screen.
  await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await importFile(page, asFile({ ...JSON.parse(readFileSync(EXAMPLE, "utf8")), id: "reopen", name: "Reopened" }));
  await page.getByRole("link", { name: "Start a project" }).click();
  await page.getByRole("button", { name: /^(Start|Create|Save)/ }).click();
  await stepDone(page);
  await settle(page);
  await page.getByRole("button", { name: "Row done" }).click();
  await row(page, "Row 2 of 6");
  const place = page.url();
  await page.close();

  const again = await context.newPage();
  await again.goto("/");
  await row(again, "Row 2 of 6");
  expect(again.url()).toBe(place);
  await expect(again.locator("#launch")).toHaveCount(0);

  // Swiping back leads to the projects, and then that is the place to open.
  await again.goBack();
  await expect(again.getByRole("heading", { name: "Projects" })).toBeVisible();
  await again.goto("/");
  await expect(again.getByRole("heading", { name: "Projects" })).toBeVisible();
});
