import type { Pattern, Project } from "@knitlog/core";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import patternFile from "../../../examples/fjord-scarf.pattern.json";
import projectFile from "../../../examples/fjord-scarf.project.json";
import { StoreProvider } from "../src/data/context.tsx";
import Patterns from "../src/screens/Patterns.tsx";
import PatternView from "../src/screens/PatternView.tsx";
import ProjectForm from "../src/screens/ProjectForm.tsx";
import Projects from "../src/screens/Projects.tsx";
import { fakeStore } from "./screensStore.ts";

const scarf = (change: Partial<Pattern> = {}) => ({ ...structuredClone(patternFile), ...change }) as Pattern;
const project = (change: Partial<Project> = {}) => ({ ...structuredClone(projectFile), ...change }) as Project;

beforeAll(() => {
  // jsdom has no modal dialogs
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(cleanup);

function open(path: string, store = fakeStore()) {
  const router = createMemoryRouter(
    [
      { path: "/", element: <Projects /> },
      { path: "/patterns", element: <Patterns /> },
      { path: "/patterns/:id", element: <PatternView /> },
      { path: "/projects/new", element: <ProjectForm /> },
      { path: "/projects/:id/edit", element: <ProjectForm /> },
      { path: "*", element: null },
    ],
    { initialEntries: [path] },
  );
  render(
    <StoreProvider store={store}>
      <RouterProvider router={router} />
    </StoreProvider>,
  );
  const saved = (id = "my-fjord-scarf") => store.getSnapshot().projects.find((r) => r.project.id === id)?.project;
  return { store, router, saved, user: userEvent.setup() };
}

const paste = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.click(screen.getByLabelText("Or paste the pattern"));
  await user.paste(text);
  await user.click(screen.getByRole("button", { name: "Import pasted text" }));
};

test("imports a pattern pasted as a Markdown answer", async () => {
  const { store, user } = open("/patterns");
  await paste(user, `Here is your pattern:\n\n\`\`\`json\n${JSON.stringify(scarf(), null, 2)}\n\`\`\`\nHappy knitting {really}!`);
  await screen.findByText("Fjord scarf is in your library");
  expect(store.getSnapshot().patterns).toHaveLength(1);
});

test("imports a chosen file", async () => {
  const { store, user } = open("/patterns");
  await user.upload(screen.getByLabelText("Pattern file"), new File([JSON.stringify(scarf())], "scarf.json", { type: "application/json" }));
  await screen.findByText("Fjord scarf is in your library");
  expect(store.getSnapshot().patterns).toHaveLength(1);
});

test("explains text that is cut off", async () => {
  const { user } = open("/patterns");
  await paste(user, JSON.stringify(scarf()).slice(0, 500));
  await screen.findByText(/Was all of it copied\?/);
});

test("lists problems by part and copies them for the chat", async () => {
  const { user } = open("/patterns");
  const writeText = vi.spyOn(navigator.clipboard, "writeText");
  const broken = scarf();
  broken.parts[0]!.steps[4]!.stitchCount = 1;
  await paste(user, JSON.stringify(broken));
  await screen.findByRole("heading", { name: "Scarf" });
  const line = "Narrow scarf/bind-off: 26 - 26 = 0 sts, but stitchCount says 1";
  expect(screen.getByText(line)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Copy problems for Claude" }));
  expect(writeText.mock.calls[0]![0]).toContain(`- ${line}`);
});

test("adds a conflicting pattern as the next version", async () => {
  const { store, user } = open("/patterns?import", fakeStore([scarf()]));
  await paste(user, JSON.stringify(scarf({ name: "Fjord scarf, longer" })));
  await user.click(await screen.findByRole("button", { name: "Add as version 2" }));
  await screen.findByText("Version 2 of Fjord scarf, longer is added");
  expect(store.getSnapshot().patterns.map((s) => s.pattern.version)).toEqual([1, 2]);
});

test("a pattern in use cannot be deleted, an unused one only after confirming", async () => {
  const used = open("/patterns", fakeStore([scarf()], [project()]));
  await used.user.click(screen.getByRole("button", { name: "Delete Fjord scarf" }));
  screen.getByText("Fjord scarf is in use");
  expect(screen.queryByRole("button", { name: "Delete pattern" })).toBeNull();
  cleanup();

  const { store, user } = open("/patterns", fakeStore([scarf()]));
  await user.click(screen.getByRole("button", { name: "Delete Fjord scarf" }));
  expect(store.getSnapshot().patterns).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "Delete pattern" }));
  await vi.waitFor(() => expect(store.getSnapshot().patterns).toHaveLength(0));
});

test("home shows where to continue", () => {
  open("/", fakeStore([scarf()], [project()]));
  screen.getByText(/until the scarf measures 180 cm/);
  screen.getByText("Next: row 15");
  screen.getByText("Size Wide, 2 of 5 steps done");
  expect(screen.getByRole("link", { name: "Continue Fjord scarf" }).getAttribute("href")).toBe("/projects/my-fjord-scarf");
});

test("changing a length also changes the number in the text", async () => {
  const { user, saved } = open("/projects/my-fjord-scarf/edit", fakeStore([scarf()], [project({ overrides: undefined })]));
  await user.selectOptions(screen.getByLabelText("Step"), "main");
  await user.click(screen.getByRole("button", { name: "Adjust this step" }));
  const length = screen.getByLabelText(/^Length from the start of the part/);
  await user.type(length, "170,5");
  await user.type(screen.getByLabelText(/^Reason/), "Tall");
  screen.getByText(/until the scarf measures 170.5 cm, ending/, { selector: "p" });
  await user.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() =>
    expect(saved()!.overrides).toEqual([
      { part: "scarf", step: "main", field: "length.cm", value: 170.5, reason: "Tall" },
      { part: "scarf", step: "main", field: "values.cm", value: 170.5 },
    ]),
  );
});

test("removing an adjustment removes both numbers", async () => {
  const { user, saved } = open("/projects/my-fjord-scarf/edit", fakeStore([scarf()], [project()]));
  await user.click(screen.getByRole("button", { name: /^Remove your change to: Length/ }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(saved()!.overrides).toBeUndefined());
});

test("numbers that no longer add up are a warning, and can be saved", async () => {
  const { user, saved } = open("/projects/my-fjord-scarf/edit", fakeStore([scarf()], [project({ overrides: undefined })]));
  await user.selectOptions(screen.getByLabelText("Step"), "cast-on");
  await user.click(screen.getByRole("button", { name: "Adjust this step" }));
  await user.type(screen.getByLabelText("Stitches after this step"), "40");
  screen.getByText("The numbers no longer add up");
  screen.getByText("Scarf, step 3: the panels cover 38 sts, but there are 40");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(saved()!.overrides?.map((o) => [o.field, o.value])).toEqual([["stitchCount", 40], ["values.sts", 40]]));
});

test("saving keeps what another device added while the form was open", async () => {
  const { user, store, saved } = open("/projects/my-fjord-scarf/edit", fakeStore([scarf()], [project()]));
  await user.type(screen.getByLabelText("Name"), "Gift");
  const notes = [{ text: "Left sleeve 2 rows longer" }];
  await act(() => store.saveProject({ ...saved()!, notes, status: "paused" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(saved()).toMatchObject({ name: "Gift", notes, status: "paused" }));
});

test("the pattern of a project opens in its own version and size", async () => {
  const { user, router } = open("/projects/my-fjord-scarf/edit", fakeStore([scarf(), scarf({ version: 2 })], [project()]));
  await user.click(screen.getByRole("link", { name: "Fjord scarf" }));
  await screen.findByText(/This is an older version/);
  screen.getByText(/Cast on 38 sts/);
  await user.click(screen.getByRole("radio", { name: "Narrow" }));
  expect(router.state.location.search).toBe("?version=1&size=Narrow");
});

test("the pattern page says how many stitches each shaping changes", () => {
  const pattern = scarf();
  pattern.parts[0]!.steps[2]!.shaping = [
    { text: "Decrease", start: 2, every: 2, times: 2, change: -2 },
    { text: "Bind off.", start: 5, changes: [-3, -1] },
  ];
  open("/patterns/fjord-scarf", fakeStore([pattern]));
  screen.getByText("On rows 2 and 4, −2 sts each time");
  screen.getByText("Row 5: −3 sts, row 6: −1 st");
});

test("another size asks first, then drops the adjustments and keeps the progress", async () => {
  const { user, saved } = open("/projects/my-fjord-scarf/edit", fakeStore([scarf()], [project()]));
  await user.selectOptions(screen.getByLabelText("Size"), "Narrow");
  screen.getByText("Changing from size Wide to Narrow");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(saved()!.size).toBe("Wide");
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save in size Narrow" }));
  await vi.waitFor(() => expect(saved()!.size).toBe("Narrow"));
  expect(saved()!.overrides).toBeUndefined();
  expect(saved()!.progress).toEqual(projectFile.progress);
});

test("starts a project with real yarn and says how many balls are needed", async () => {
  const pattern = scarf();
  pattern.yarns[0]!.metres = [300, 460];
  const { user, store, router } = open("/projects/new?pattern=fjord-scarf&size=Wide", fakeStore([pattern]));
  await user.type(screen.getByLabelText("Brand"), "Example Yarns");
  await user.type(screen.getByLabelText("Metres per ball"), "110");
  await user.type(screen.getByLabelText("Balls you have"), "3");
  expect(screen.getByText(/You need about/).textContent).toBe("You need about 5 balls for size Wide, so you are 2 balls short.");
  await user.click(screen.getByRole("button", { name: "Start knitting" }));
  await vi.waitFor(() => expect(store.getSnapshot().projects).toHaveLength(1));
  const { project: made } = store.getSnapshot().projects[0]!;
  expect(made).toMatchObject({ size: "Wide", status: "active", yarns: [{ for: "main", brand: "Example Yarns", metresPerBall: 110, balls: 3 }] });
  expect(made.startedOn).toMatch(/^\d{4}-\d\d-\d\d$/);
  await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/projects/${made.id}`));
});

test("offers a newer version only when the project fits it", async () => {
  const fits = open("/projects/my-fjord-scarf/edit", fakeStore([scarf(), scarf({ version: 2 })], [project()]));
  await fits.user.click(screen.getByRole("button", { name: "Switch to version 2" }));
  await fits.user.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(fits.saved()!.patternVersion).toBe(2));
  cleanup();

  const renamed = scarf({ version: 2 });
  renamed.parts[0]!.steps[2]!.id = "body";
  open("/projects/my-fjord-scarf/edit", fakeStore([scarf(), renamed], [project()]));
  screen.getByText("Version 2 of the pattern does not fit this project");
  expect(screen.queryByRole("button", { name: /Switch/ })).toBeNull();
});

test("asks before leaving with unsaved changes", async () => {
  const { user, router } = open("/projects/my-fjord-scarf/edit", fakeStore([scarf()], [project()]));
  await user.type(screen.getByLabelText("Name"), "Gift");
  await user.click(screen.getByRole("link", { name: "Cancel" }));
  await user.click(await screen.findByRole("button", { name: "Keep editing" }));
  expect(router.state.location.pathname).toBe("/projects/my-fjord-scarf/edit");
  await user.click(screen.getByRole("link", { name: "Cancel" }));
  await user.click(await screen.findByRole("button", { name: "Leave" }));
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/projects/my-fjord-scarf"));
});
