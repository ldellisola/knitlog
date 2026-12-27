import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pattern, Project } from "@knitlog/core";
import { StoreProvider } from "../src/data/context.tsx";
import type { Snapshot } from "../src/data/types.ts";
import Knit from "../src/knit/Knit.tsx";
import { fakeStore, scarf, scarfProject, untilRaglan, yoke, yokeProject } from "./knit-fixtures.ts";

beforeEach(() => {
  window.scrollTo = () => {};
  localStorage.clear();
  // Every press comes long after the last one, except where a test is about quick ones.
  let time = 0;
  vi.spyOn(performance, "now").mockImplementation(() => (time += 1000));
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open(pattern: Pattern | undefined, project: Project, snapshot?: Partial<Snapshot>, id = project.id) {
  const fake = fakeStore(pattern ? [pattern] : [], [project], snapshot);
  const router = createMemoryRouter([{ path: "/projects/:id", element: <Knit /> }], { initialEntries: [`/projects/${id}`] });
  render(
    <StoreProvider store={fake.store}>
      <RouterProvider router={router} />
    </StoreProvider>,
  );
  return { ...fake, user: userEvent.setup() };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => user.click(button(name));
const says = (text: string) => screen.getAllByRole("status").some((s) => s.textContent!.includes(text));
const raglan = { ...yokeProject, progress: untilRaglan };

describe("rows", () => {
  it("shows the row being knitted, which is one more than the rows finished", () => {
    open(scarf, scarfProject);
    expect(says("Row 15")).toBe(true);
    expect(screen.getByText("Right side", { exact: false })).toBeTruthy();
    expect(screen.getByText("p1, k4, p1")).toBeTruthy(); // cable row 3
    expect(screen.getByText("Your change:").parentElement!.textContent).toBe("Your change: 180 cm, I want it longer");
    expect(screen.getAllByText("Your change:")).toHaveLength(1);
  });

  it("turns the work, and the order of the panels, on every flat row", async () => {
    const { user, project } = open(scarf, scarfProject);
    const panels = () => within(screen.getByRole("list", { name: "In the order you knit them" })).getAllByRole("heading").map((h) => h.textContent!.split(/\d/)[0]);
    expect(panels()).toEqual(["Garter stitch", "Lace", "Cable", "Garter stitch"]);
    await press(user, "Row done");
    expect(says("Row 16")).toBe(true);
    expect(screen.getByText("Wrong side")).toBeTruthy();
    expect(panels()).toEqual(["Garter stitch", "Cable", "Lace", "Garter stitch"]);
    expect(screen.getByText("k1, p4, k1")).toBeTruthy();
    await waitFor(() => expect(project().progress!["scarf#1/main"]).toEqual({ row: 15 }));
  });

  it("does not take a double tap on step done for the next step too", async () => {
    vi.mocked(performance.now).mockRestore();
    const { user, project } = open(yoke, yokeProject);
    await new Promise((resolve) => setTimeout(resolve, 550));
    await user.dblClick(button("Step done"));
    await waitFor(() => expect(project().progress).toEqual({ "sleeve#1/cast-on": { done: true } }));
    expect(says("Repeat 1 of 6")).toBe(true);
  });

  it("moves the focus from the last row to step done", async () => {
    const { user } = open(yoke, { ...raglan, progress: { ...untilRaglan, "yoke#1/raglan": { row: 39 } } });
    button("Round done").focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(button("Step done"));
  });

  it("follows the side of the step for a chart that is also used in the round", () => {
    const both = structuredClone(yoke);
    both.parts[1]!.steps[2] = { id: "front", text: "Knit flat.", worked: "flat", rows: 4, work: [{ chart: "terns", fit: "anchored", loop: true }] };
    open(both, { ...raglan, progress: { ...untilRaglan, "yoke#1/raglan": { done: true }, "yoke#1/front": { row: 1 } } });
    expect(screen.getByText("Wrong side", { exact: false })).toBeTruthy();
    expect(screen.getByRole("img", { name: /Row 2: Purl: / })).toBeTruthy();
  });

  it("carries on in the chart where the step before stopped", () => {
    const pattern = structuredClone(scarf);
    pattern.parts[0]!.steps[2]!.work = [{ chart: "lace", loop: true }];
    pattern.parts[0]!.steps[3]!.work = [{ chart: "lace", loop: true, continues: true }];
    const main = (progress: object) => ({ ...scarfProject, progress: { ...scarfProject.progress, "scarf#1/main": { done: true, ...progress } } });
    open(pattern, main({ row: 5 }));
    expect(screen.getByText("chart row 2 of 4")).toBeTruthy();
    cleanup();
    open(pattern, main({ row: 0 }));
    expect(screen.getByText(/were not counted/)).toBeTruthy();
  });

  it("counts quick taps while still saving, and undoes", async () => {
    const { user, project } = open(scarf, scarfProject);
    await user.tripleClick(button("Row done"));
    expect(says("Row 18")).toBe(true);
    await press(user, "Undo row");
    await waitFor(() => expect(project().progress!["scarf#1/main"]).toEqual({ row: 16 }));
    expect(says("Row 17")).toBe(true);
  });

  it("can set the row directly", async () => {
    const { user, project } = open(scarf, scarfProject);
    await press(user, "Set row");
    const field = screen.getByRole("spinbutton");
    await user.clear(field);
    await user.type(field, "30{Enter}");
    expect(says("Row 30")).toBe(true);
    await waitFor(() => expect(project().progress!["scarf#1/main"]!.row).toBe(29));
  });

  it("offers to finish after the last row, and only then moves on", async () => {
    const start = { ...scarfProject, progress: { "scarf#1/cast-on": { done: true }, "scarf#1/lower-border": { row: 5 } } };
    const { user, project } = open(scarf, start);
    expect(says("Row 6 of 6")).toBe(true);
    await press(user, "Row done");
    expect(says("All 6 rows done")).toBe(true);
    expect(screen.queryByRole("button", { name: "Row done" })).toBeNull();
    expect(project().progress!["scarf#1/lower-border"]?.done).toBeUndefined();
    await press(user, "Step done");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Work the panels");
    await waitFor(() => expect(project().progress!["scarf#1/lower-border"]).toEqual({ row: 6, done: true }));
    await press(user, "Undo step done");
    expect(says("All 6 rows done")).toBe(true);
  });

  it("keeps counting in a step worked to a length until it is marked done", async () => {
    const { user } = open(scarf, scarfProject);
    await press(user, "Step done");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("garter");
    expect(says("Row 1 of 6")).toBe(true);
  });
});

describe("repeats and shaping", () => {
  it("shows shaping now, warns of it on the round before, and keeps a separate count of repeats", async () => {
    const { user, project } = open(yoke, raglan);
    expect(says("Round 1 of 40")).toBe(true);
    expect(screen.getByText("On the next round:")).toBeTruthy();
    await press(user, "Round done");
    expect(screen.getByText("Decrease at each marker", { selector: ".kn-shaping-text" }).nextElementSibling!.textContent).toBe("1 of 20, −8 sts");
    await press(user, "Repeat done");
    expect(says("Round 2 of 40")).toBe(true);
    expect(says("Repeat 2 of 3")).toBe(true);
    await waitFor(() => expect(project().progress!["yoke#1/raglan"]).toEqual({ row: 1, count: 1 }));
  });

  it("uses the main button for a step with only repeats", async () => {
    const { user } = open(yoke, { ...yokeProject, progress: { "sleeve#1/cast-on": { done: true }, "sleeve#1/increase": { count: 5 } } });
    expect(says("Repeat 6 of 6")).toBe(true);
    await press(user, "Repeat done");
    expect(says("All 6 repeats done")).toBe(true);
    await press(user, "Step done");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Knit even");
  });
});

describe("steps", () => {
  it("looks at another step without changing progress, and comes back", async () => {
    const { user, project } = open(yoke, yokeProject);
    await press(user, "All steps");
    expect(screen.getByRole("heading", { name: /Sleeve 2 of 2/ })).toBeTruthy();
    await press(user, /Bind off/);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Bind off.");
    expect(project().progress).toBeUndefined();
    await press(user, "Back to current");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("Cast on 40");
  });

  it("can be knitted out of order, going on from there", async () => {
    const { user, project } = open(yoke, yokeProject);
    await press(user, "All steps");
    await user.click(within(screen.getByRole("region", { name: "Sleeve 2 of 2" })).getByRole("button", { name: /Cast on/ }));
    await press(user, "Knit this step now");
    await press(user, "Step done");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("increase 1 st");
    expect(screen.getByText("Sleeve 2 of 2")).toBeTruthy();
    await waitFor(() => expect(Object.keys(project().progress!)).toEqual(["sleeve#2/cast-on"]));
    cleanup();
    open(yoke, project()); // the next time
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("increase 1 st");
    expect(screen.getByText("Sleeve 2 of 2")).toBeTruthy();
  });

  it("makes a planned project active when it is knitted", async () => {
    const { user, project } = open(yoke, { ...yokeProject, status: "planned" });
    await press(user, "Step done");
    await waitFor(() => expect(project()).toMatchObject({ status: "active", startedOn: expect.any(String), progress: { "sleeve#1/cast-on": { done: true } } }));
  });

  it("marks steps done and not done in the list, keeping their rows", async () => {
    const { user, project } = open(scarf, scarfProject);
    await press(user, "All steps");
    const border = screen.getAllByRole("checkbox", { name: /6 rows of garter/ })[0]!;
    await user.click(border);
    await waitFor(() => expect(project().progress!["scarf#1/lower-border"]).toEqual({ done: false, row: 6 }));
    await user.click(border);
    await waitFor(() => expect(project().progress!["scarf#1/lower-border"]).toEqual({ done: true, row: 6 }));
  });
});

it("offers to finish the project when every step is done", async () => {
  const done = Object.fromEntries(["cast-on", "lower-border", "main", "upper-border", "bind-off"].map((s) => [`scarf#1/${s}`, { done: true }]));
  const { user, project } = open(scarf, { ...scarfProject, progress: done });
  await press(user, "Mark project finished");
  await screen.findByText(/5 steps, finished on/);
  expect(project().status).toBe("finished");
  expect(project().finishedOn).toMatch(/^\d{4}-\d\d-\d\d$/);
});

it("adds notes to the project and removes them after asking", async () => {
  const { user, project } = open(scarf, scarfProject);
  await press(user, "Details");
  await user.type(screen.getByLabelText("New note"), "Changed ball here");
  await press(user, "Close");
  await press(user, "Details");
  await press(user, "Add note");
  await waitFor(() => expect(project().notes![1]).toMatchObject({ text: "Changed ball here", part: "scarf", step: "main" }));
  await press(user, /Remove note: Changed/);
  expect(project().notes).toHaveLength(2);
  await press(user, "Remove note");
  await waitFor(() => expect(project().notes).toHaveLength(1));
});

it("explains what is wrong when it cannot be followed", () => {
  open(scarf, scarfProject, { ready: false });
  expect(screen.getByRole("status").textContent).toBe("Opening your knitting");
  cleanup();
  open(scarf, scarfProject, {}, "other");
  expect(screen.getByRole("heading").textContent).toBe("This project is not here");
  cleanup();
  open({ ...scarf, version: 2 }, scarfProject);
  expect(screen.getByRole("heading").textContent).toBe("The pattern is missing");
  cleanup();
  open(scarf, { ...scarfProject, size: "Huge" });
  expect(screen.getByRole("heading").textContent).toBe("Choose a size");
});

it("asks for the screen lock again when the page is shown again, and lets go on request", async () => {
  const release = vi.fn(async () => {});
  const request = vi.fn(async () => ({ release }));
  Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
  const { user } = open(scarf, scarfProject);
  expect(request).toHaveBeenCalledTimes(1);
  document.dispatchEvent(new Event("visibilitychange"));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await press(user, "Screen stays on");
  expect(release).toHaveBeenCalled();
  expect(button("Screen may sleep")).toBeTruthy();
  Reflect.deleteProperty(navigator, "wakeLock");
});
