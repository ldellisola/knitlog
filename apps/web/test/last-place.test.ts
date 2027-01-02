import { beforeEach, expect, it, vi } from "vitest";
import { forgetPlace, rememberPlace, returnToPlace } from "../src/ui/lastPlace.ts";

const start = (path: string, installed = true) => {
  history.replaceState(null, "", path);
  vi.stubGlobal("matchMedia", () => ({ matches: installed }));
  returnToPlace();
  return location.pathname + location.search;
};
beforeEach(() => localStorage.clear());

it("opens the installed app where it was left", () => {
  rememberPlace("/projects/p?step=body");
  expect(start("/")).toBe("/projects/p?step=body");
  expect(start("/patterns")).toBe("/patterns");
  expect(start("/", false)).toBe("/");
});

it("does not go back to a form, or to a page that crashed", () => {
  rememberPlace("/projects/p");
  rememberPlace("/projects/p/edit");
  rememberPlace("/projects/new?pattern=x");
  expect(start("/")).toBe("/projects/p");
  forgetPlace();
  expect(start("/")).toBe("/");
});
