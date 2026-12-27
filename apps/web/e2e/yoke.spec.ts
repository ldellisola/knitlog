import { expect, test } from "@playwright/test";
import { yoke } from "../test/knit-fixtures.ts";
import { asFile, importFile, onServer, row, settle, stepDone } from "./helpers.ts";

test("a colourwork yoke with raglan decreases in the same rounds", async ({ page }) => {
  await importFile(page, asFile(yoke));
  await page.getByRole("link", { name: "Start a project" }).click();
  await page.getByLabel("Size").selectOption("M");
  await page.getByRole("button", { name: "Start knitting" }).click();

  await test.step("both sleeves, counting the increases", async () => {
    for (const sleeve of ["Sleeve 1 of 2", "Sleeve 2 of 2"]) {
      await expect(page.getByText(sleeve, { exact: true })).toBeVisible();
      await stepDone(page);
      await settle(page);
      for (let i = 0; i < 8; i++) await page.getByRole("button", { name: "Repeat done" }).click();
      await row(page, "All 8 repeats done");
      await stepDone(page);
      await expect(page.getByText("46 cm")).toBeVisible();
      await stepDone(page);
    }
    await stepDone(page);
  });

  await test.step("the chart row and the decrease move together", async () => {
    const now = page.getByRole("region", { name: "This round" });
    await expect(now.getByText("On the next round: Decrease at each marker 1 of 20, −8 sts")).toBeVisible();
    await expect(now.getByText("chart row 1 of 14")).toBeVisible();
    await expect(now.getByText("all navy")).toBeVisible();
    await settle(page);
    await page.getByRole("button", { name: "Round done" }).click();
    await expect(now.getByText("1 of 20, −8 sts")).toBeVisible();
    await expect(now.getByText("chart row 2 of 14")).toBeVisible();

    // The chart starts again after its 14 rounds, the decreases carry on.
    await page.getByRole("button", { name: "Set round" }).click();
    await page.getByLabel(/Which round/).fill("16");
    await page.getByRole("dialog").getByRole("button", { name: "Set round" }).click();
    await row(page, "Round 16 of 40");
    await expect(now.getByText("8 of 20, −8 sts")).toBeVisible();
    await expect(now.getByText("chart row 2 of 14")).toBeVisible();
    await expect.poll(async () => (await onServer(page, yoke.id))[0]?.progress?.["yoke#1/raglan"]).toEqual({ row: 15 });
  });
});
