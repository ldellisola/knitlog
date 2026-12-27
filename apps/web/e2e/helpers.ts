import { expect, type Page } from "@playwright/test";
import type { Project, ServerState } from "@knitlog/core";

export const EXAMPLE = new URL("../../../examples/fjord-scarf.pattern.json", import.meta.url).pathname;

/** Imports a file the way a person does. */
export async function importFile(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto("/patterns?import");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose a file" }).click();
  await (await chooser).setFiles(file);
}

export const asFile = (content: unknown) => ({ name: "pattern.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(content)) });

export const row = (page: Page, text: string) => expect(page.getByRole("status").getByText(text, { exact: true })).toBeVisible();

/** Projects of a pattern, as the server has them. Page.request ignores setOffline, so this also works offline. */
export async function onServer(page: Page, patternId: string): Promise<Project[]> {
  const state = (await (await page.request.get("/api/state")).json()) as ServerState;
  return state.projects.map((r) => r.project).filter((p) => p.patternId === patternId);
}

/** The app ignores presses just after a step appears, because they belong to a double tap. */
export const settle = (page: Page) => page.waitForTimeout(600);

export async function stepDone(page: Page) {
  await settle(page);
  await page.getByRole("button", { name: "Step done", exact: true }).click();
}
