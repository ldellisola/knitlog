import { expect, test } from "@playwright/test";
import { EXAMPLE, importFile, onServer, row, settle, stepDone } from "./helpers.ts";

test("knit the example, offline too, and pick it up on another device", async ({ page, context, browser }) => {
  const knit = page.getByRole("button", { name: "Row done", exact: true });
  const main = async () => (await onServer(page, "fjord-scarf"))[0]?.progress?.["scarf#1/main"];

  await test.step("import and start a project", async () => {
    await importFile(page, EXAMPLE);
    await expect(page.getByRole("heading", { name: "Fjord scarf is in your library" })).toBeVisible();
    await page.getByRole("link", { name: "Start a project" }).click();
    await page.getByLabel("Name").fill("Blue scarf");
    await page.getByLabel("Size").selectOption("Wide");
    await page.getByLabel("Brand").fill("Fjellgarn");
    await page.getByLabel("Shade").fill("12 Dusty green");
    await page.getByLabel("Part").selectOption("scarf");
    await page.getByRole("combobox", { name: "Step", exact: true }).selectOption("main");
    await page.getByRole("button", { name: "Adjust this step" }).click();
    await page.getByLabel("Length from the start of the part (cm)").fill("180");
    await page.getByLabel("Reason").fill("longer");
    await expect(page.getByText("until the scarf measures 180 cm").first()).toBeVisible();
    await page.getByRole("button", { name: "Start knitting" }).click();
  });

  await test.step("follow rows, undo, and finish steps", async () => {
    await expect(page.getByRole("heading", { name: "Cast on 38 sts." })).toBeVisible();
    await stepDone(page);
    await expect(page.getByRole("heading", { name: "Work 6 rows of garter stitch." })).toBeVisible();
    await settle(page);
    for (let i = 0; i < 4; i++) await knit.click();
    await row(page, "Row 5 of 6");
    await page.getByRole("button", { name: "Undo row" }).click();
    await row(page, "Row 4 of 6");
    for (let i = 0; i < 3; i++) await knit.click();
    await row(page, "All 6 rows done");
    await stepDone(page);

    await expect(page.getByRole("heading", { name: /measures 180 cm/ })).toBeVisible();
    await expect(page.getByText("Your change: 180 cm, longer")).toBeVisible();
    await settle(page);
    for (let i = 0; i < 5; i++) await knit.click();
    await row(page, "Row 6");
    await expect(page.getByText(/^Wrong side/)).toBeVisible();
  });

  await test.step("a reload keeps the progress", async () => {
    await page.reload();
    await row(page, "Row 6");
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    expect(await main()).toEqual({ row: 5 });
  });

  await test.step("offline, with a reload from the service worker", async () => {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.reload();
    await row(page, "Row 6");
    await settle(page);
    for (let i = 0; i < 3; i++) await knit.click();
    await row(page, "Row 9");
    await expect(page.getByText(/^Offline, \d+ to send$/)).toBeVisible();
    await page.reload();
    await row(page, "Row 9");
    expect(await main()).toEqual({ row: 5 });
  });

  await test.step("back online, the server gets it", async () => {
    await context.setOffline(false);
    await expect.poll(main).toEqual({ row: 8 });
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  });

  await test.step("another device sees the same, and deletes", async () => {
    const other = await (await browser.newContext()).newPage();
    await other.goto("/");
    await other.getByRole("link", { name: "Continue Blue scarf" }).click();
    await row(other, "Row 9");
    await other.goto("/patterns");
    await other.getByRole("button", { name: "Delete Fjord scarf" }).click();
    await expect(other.getByRole("heading", { name: "Fjord scarf is in use" })).toBeVisible();
    await other.getByRole("link", { name: "Blue scarf" }).click();
    await expect(other.getByLabel("Brand")).toHaveValue("Fjellgarn");
    await other.getByRole("button", { name: "Delete project" }).click();
    await other.getByRole("dialog").getByRole("button", { name: "Delete project" }).click();
    await expect.poll(() => onServer(page, "fjord-scarf")).toEqual([]);

    await page.reload();
    await expect(page.getByRole("heading", { name: "This project is not here" })).toBeVisible();
    await page.goto("/patterns");
    await page.getByRole("button", { name: "Delete Fjord scarf" }).click();
    await page.getByRole("button", { name: "Delete pattern" }).click();
    await expect(page.getByRole("link", { name: /Fjord scarf/ })).toBeHidden();
  });
});
