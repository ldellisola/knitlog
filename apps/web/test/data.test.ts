import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Pattern, Project } from "@knitlog/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createStore, type LocalStore } from "../src/data/store.ts";
import { FakeServer, json } from "./data-server.ts";

const example = (name: string) => JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../examples", name), "utf8"));
const scarf = (changes: Partial<Pattern> = {}): Pattern => ({ ...example("fjord-scarf.pattern.json"), ...changes });
const project = (changes: Partial<Project> = {}): Project => ({ ...example("fjord-scarf.project.json"), id: "p", progress: {}, ...changes });

const CAST_ON = "scarf#1/cast-on";
const MAIN = "scarf#1/main";

let server: FakeServer;
let stores: LocalStore[];
let testNumber = 0;

beforeEach(() => {
  server = new FakeServer();
  stores = [];
  testNumber++;
});
afterEach(() => {
  stores.forEach((s) => s.close());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Opening the same device twice gives two tabs. Changes only sync when a test says so, unless delay is set. */
function open(device = "phone", delay = 1e6): LocalStore {
  const store = createStore({ name: `${testNumber}-${device}`, fetch: server.fetch, delay });
  stores.push(store);
  return store;
}

async function ready(store: LocalStore) {
  await vi.waitFor(() => expect(store.getSnapshot().ready).toBe(true));
  return store;
}

async function withProject(device?: string) {
  const store = await ready(open(device));
  await store.importPattern(scarf());
  await store.saveProject(project());
  await store.syncNow();
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
  server.log = [];
  return store;
}

const local = (store: LocalStore, id = "p") => store.getSnapshot().projects.find((r) => r.project.id === id);
const progress = (store: LocalStore) => local(store)?.project.progress;
const remote = (id = "p") => server.projects.get(id);
const versions = (store: LocalStore) => store.getSnapshot().patterns.map((s) => s.pattern.version).sort();
const setClock = (time: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(time));
};

test("importing", async () => {
  const store = await ready(open());
  expect(await store.importPattern({ nonsense: true })).toMatchObject({ ok: false, reason: "problems" });
  expect(await store.importPattern("nonsense", { asVersion: 2 })).toMatchObject({ ok: false, reason: "problems" });
  expect(await store.importPattern(scarf())).toMatchObject({ ok: true, status: "added" });
  expect(await store.importPattern(scarf())).toMatchObject({ ok: true, status: "unchanged" });
  expect(await store.importPattern(scarf({ version: 4 }))).toMatchObject({ ok: true, status: "new-version" });
  expect(await store.importPattern(scarf({ name: "Other" }))).toEqual({ ok: false, reason: "conflict", nextVersion: 5 });
  expect(await store.importPattern(scarf({ name: "Other" }), { asVersion: 5 })).toMatchObject({ ok: true, status: "new-version", pattern: { version: 5 } });
  expect(versions(store)).toEqual([1, 4, 5]);
});

test("a tap survives a page that closes before the database has it", async () => {
  const store = await withProject();
  await store.setProgress("p", CAST_ON, { done: true });
  await store.setProgress("p", MAIN, { row: 4 });
  expect(localStorage).toHaveLength(0);

  // What closing does: the unfinished write is dropped.
  const database = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(() => {
    throw new Error("closing");
  });
  await expect(store.setProgress("p", MAIN, { row: 5 })).rejects.toThrow("closing");
  store.close();
  database.mockRestore();

  const reloaded = await ready(open());
  expect(progress(reloaded)).toEqual({ [CAST_ON]: { done: true }, [MAIN]: { row: 5 } });
  expect(localStorage).toHaveLength(0);
  await reloaded.syncNow();
  expect(remote()?.project.progress?.[MAIN]).toEqual({ row: 5 });
});

test("a recovered tap does not replace something newer", async () => {
  const store = await withProject();
  await store.setProgress("p", MAIN, { row: 9 });
  store.close();
  const tap = { id: "p", step: MAIN, progress: { row: 3 }, at: "2020-01-01T00:00:00.000Z" };
  localStorage.setItem(`${testNumber}-phone:tap:p/${MAIN}`, JSON.stringify(tap));
  localStorage.setItem(`${testNumber}-phone:tap:gone/${MAIN}`, JSON.stringify({ ...tap, id: "gone" }));
  expect(progress(await ready(open()))?.[MAIN]).toEqual({ row: 9 });
  expect(localStorage).toHaveLength(0);
});

test("changes made offline survive a reload and then sync", async () => {
  server.offline = true;
  const before = await ready(open());
  await before.importPattern(scarf());
  await before.saveProject(project());
  await before.setProgress("p", CAST_ON, { done: true });
  await before.syncNow();
  expect(before.getSnapshot().sync).toMatchObject({ state: "offline", pending: 3 });
  before.close();

  const after = await ready(open());
  expect(progress(after)).toEqual({ [CAST_ON]: { done: true } });
  expect(after.getSnapshot().sync.pending).toBe(3);
  server.offline = false;
  await after.syncNow();
  expect(server.log.slice(0, 3)).toEqual(["PUT patterns/fjord-scarf/1", "PUT projects/p", "PATCH projects/p/progress"]);
  expect(after.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
  expect(remote()!.project.progress).toEqual({ [CAST_ON]: { done: true } });
});

test("rapid taps show at once, keep their order and are sent together", async () => {
  const store = await withProject();
  const taps = Array.from({ length: 30 }, (_, i) => {
    const saved = store.setProgress("p", MAIN, { row: (progress(store)?.[MAIN]?.row ?? 0) + 1 });
    expect(progress(store)?.[MAIN]?.row).toBe(i + 1);
    return saved;
  });
  await Promise.all(taps);
  store.close();

  const reloaded = await ready(open());
  expect(progress(reloaded)?.[MAIN]?.row).toBe(30);
  await reloaded.syncNow();
  expect(remote()!.project.progress?.[MAIN]).toEqual({ row: 30 });
  expect(server.log.filter((r) => r.startsWith("PATCH"))).toHaveLength(1);
});

test("changes are sent by themselves", async () => {
  const store = await ready(open("phone", 5));
  await store.importPattern(scarf());
  await vi.waitFor(() => expect(server.patterns.size).toBe(1));
  await vi.waitFor(() => expect(store.getSnapshot().sync.state).toBe("synced"));
});

test("retries after losing the connection, and when it returns", async () => {
  const store = await withProject();
  server.offline = true;
  await store.setProgress("p", MAIN, { row: 2 });
  await store.syncNow();
  expect(store.getSnapshot().sync.state).toBe("offline");
  server.offline = false;
  window.dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 }));

  server.intercept = () => json(503, { error: "Busy" });
  await store.setProgress("p", MAIN, { row: 3 });
  await store.syncNow();
  expect(store.getSnapshot().sync).toEqual({ state: "offline", pending: 1 });
  server.intercept = undefined;
  await vi.waitFor(() => expect(remote()!.project.progress?.[MAIN]?.row).toBe(3), 4000); // the backoff
});

test("the snapshot only changes when something changed", async () => {
  const store = await withProject();
  const before = store.getSnapshot();
  const listener = vi.fn();
  store.subscribe(listener);
  document.dispatchEvent(new Event("visibilitychange")); // a sync that finds nothing new
  await vi.waitFor(() => expect(server.log).toEqual(["GET state"]));
  await new Promise((r) => setTimeout(r, 30));
  expect(store.getSnapshot()).toBe(before);
  expect(listener).not.toHaveBeenCalled();

  await store.setProgress("p", MAIN, { row: 1 });
  expect(store.getSnapshot().patterns).toBe(before.patterns);
  expect(store.getSnapshot().projects).not.toBe(before.projects);
});

test("two devices: different steps combine, on the same step the latest wins", async () => {
  const phone = await withProject("phone");
  const tablet = await ready(open("tablet"));
  await tablet.syncNow();

  await tablet.setProgress("p", CAST_ON, { done: true });
  await tablet.setProgress("p", MAIN, { row: 5 });
  await new Promise((r) => setTimeout(r, 5));
  await phone.setProgress("p", MAIN, { row: 7 });
  await phone.saveProject(project({ name: "For me" }));
  await phone.syncNow();
  await tablet.syncNow();
  await phone.syncNow();
  for (const device of [phone, tablet]) {
    expect(progress(device)).toEqual({ [CAST_ON]: { done: true }, [MAIN]: { row: 7 } });
    expect(local(device)!.project.name).toBe("For me");
  }
});

test("a device with a slow clock can still change what a fast one wrote", async () => {
  setClock("2030-01-01T12:00:00.000Z");
  const fast = await withProject("fast");
  await fast.setProgress("p", MAIN, { row: 5 });
  await fast.syncNow();

  setClock("2030-01-01T11:00:00.000Z");
  const slow = await ready(open("slow"));
  await slow.syncNow();
  await slow.setProgress("p", MAIN, { row: 6 });
  await slow.setProgress("p", MAIN, { row: 7 });
  await slow.saveProject(project({ name: "Renamed" }));
  await slow.syncNow();
  expect(remote()!.project).toMatchObject({ name: "Renamed", progress: { [MAIN]: { row: 7 } } });
});

test("changes made while the clock was far ahead are sent once it is right again", async () => {
  const DAY = 24 * 60 * 60 * 1000;
  const store = await withProject();
  const now = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now + 30 * DAY);
  await store.setProgress("p", MAIN, { row: 3 });
  server.refuseAfter = () => now + DAY;
  await store.syncNow();
  expect(store.getSnapshot().sync).toMatchObject({ state: "error", pending: 1 });

  vi.setSystemTime(now + 1000);
  await store.setProgress("p", CAST_ON, { done: true });
  await store.syncNow();
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
  expect(remote()!.project.progress).toEqual({ [CAST_ON]: { done: true }, [MAIN]: { row: 3 } });
  expect(Date.parse(remote()!.progressAt[MAIN]!)).toBeLessThan(now + DAY);
});

test("a clock that is far behind does not push back unsent changes", async () => {
  const store = await withProject();
  await store.setProgress("p", MAIN, { row: 3 });
  await store.syncNow();
  setClock("2020-01-01T12:00:00.000Z");
  await store.setProgress("p", MAIN, { row: 4 });
  await store.setProgress("p", MAIN, { row: 5 });
  await store.syncNow();
  expect(remote()!.project.progress?.[MAIN]).toEqual({ row: 5 });
});

test("a change made while the previous one is on its way is sent too", async () => {
  const store = await withProject();
  await store.setProgress("p", MAIN, { row: 1 });
  await store.saveProject(project({ name: "First" }));
  const meanwhile: Record<string, () => Promise<void>> = {
    PUT: () => store.saveProject(project({ name: "Second" })),
    PATCH: () => store.setProgress("p", MAIN, { row: 2 }),
  };
  server.beforeAnswer = async (method) => {
    const change = meanwhile[method];
    delete meanwhile[method];
    await change?.();
  };
  await store.syncNow();
  expect(remote()!.project).toMatchObject({ name: "Second", progress: { [MAIN]: { row: 2 } } });
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
});

test("a change made while the server's state is on its way is not overwritten", async () => {
  const store = await withProject();
  server.beforeAnswer = async () => {
    server.beforeAnswer = undefined;
    await store.setProgress("p", MAIN, { row: 9 });
    await store.saveProject(project({ id: "new" }));
  };
  await store.syncNow();
  expect(progress(store)?.[MAIN]?.row).toBe(9);
  expect(local(store, "new")).toBeDefined();
  await store.syncNow();
  expect(remote()!.project.progress?.[MAIN]?.row).toBe(9);
  expect(remote("new")).toBeDefined();
});

test("a refused change does not block others, is not repeated, and stays on the device", async () => {
  const store = await withProject();
  await store.saveProject(project({ id: "bad", name: "Bad one" }));
  await store.setProgress("bad", MAIN, { row: 1 });
  await store.setProgress("p", MAIN, { row: 4 });
  server.intercept = (_, path) => (path.startsWith("projects/bad") ? json(422, { problems: [{ where: "size", message: "is odd" }] }) : undefined);
  await store.syncNow();

  expect(remote()!.project.progress?.[MAIN]?.row).toBe(4);
  expect(store.getSnapshot().sync).toMatchObject({ state: "error", pending: 2, message: expect.stringMatching(/"Bad one": size: is odd/) });
  expect(progress(store)).toBeDefined();
  expect(local(store, "bad")!.project.progress).toEqual({ [MAIN]: { row: 1 } });

  const attempts = () => server.log.filter((r) => r.includes("/bad")).length;
  expect(attempts()).toBe(1);
  const reads = server.log.length;
  window.dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(server.log.length).toBeGreaterThan(reads));
  expect(attempts()).toBe(1);

  server.intercept = undefined;
  await store.syncNow();
  expect(remote("bad")!.project.progress).toEqual({ [MAIN]: { row: 1 } });
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
});

test("one refused step does not hold up the other steps", async () => {
  const store = await withProject();
  await store.setProgress("p", CAST_ON, { done: true });
  await store.setProgress("p", MAIN, { row: -5 });
  await store.syncNow();
  expect(remote()!.project.progress).toEqual({ [CAST_ON]: { done: true } });
  expect(store.getSnapshot().sync).toMatchObject({ state: "error", pending: 1 });
  await store.setProgress("p", MAIN, { row: 5 });
  await store.syncNow();
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
});

test("progress on a step that a newer pattern version no longer has does not get stuck", async () => {
  const store = await withProject();
  await store.setProgress("p", MAIN, { row: 3 });
  const next = JSON.parse(JSON.stringify(scarf({ version: 2 })).replaceAll('"main","text"', '"middle","text"')) as Pattern;
  expect(next.parts[0]!.steps.map((s) => s.id)).toContain("middle");
  expect(await store.importPattern(next)).toMatchObject({ ok: true });
  await store.saveProject(project({ patternVersion: 2, overrides: [], notes: [] }));
  await store.syncNow();
  expect(store.getSnapshot().sync.pending).toBe(0);
  expect(remote()!.project.patternVersion).toBe(2);
});

test("deleting reaches the server and other devices", async () => {
  const phone = await withProject("phone");
  const tablet = await ready(open("tablet"));
  await tablet.syncNow();
  await expect(phone.deletePattern("fjord-scarf")).rejects.toThrow(/project uses/);

  await phone.setProgress("p", MAIN, { row: 1 });
  await phone.deleteProject("p");
  await phone.deletePattern("fjord-scarf");
  await phone.syncNow();
  expect([server.projects.size, server.patterns.size]).toEqual([0, 0]);
  await tablet.syncNow();
  expect(tablet.getSnapshot()).toMatchObject({ projects: [], patterns: [], sync: { state: "synced", pending: 0 } });
});

test("a pattern deleted and imported again offline replaces the old one", async () => {
  const store = await withProject();
  await store.importPattern(scarf({ version: 2 }));
  await store.syncNow();
  await store.deleteProject("p");
  await store.deletePattern("fjord-scarf");
  await store.importPattern(scarf({ name: "New content" }));
  await store.saveProject(project());
  await store.syncNow();
  expect([...server.patterns.values()].map((s) => s.pattern.name)).toEqual(["New content"]);
  expect(remote()!.project.progress).toEqual({});
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
});

test("a project deleted elsewhere: unsent progress is dropped, unsent settings bring it back", async () => {
  const phone = await withProject("phone");
  await phone.saveProject(project({ id: "q" }));
  await phone.setProgress("q", CAST_ON, { done: true });
  await phone.syncNow();
  server.projects.clear();
  await phone.setProgress("p", MAIN, { row: 3 });
  await phone.saveProject(project({ id: "q", name: "Kept" }));
  await phone.syncNow();
  expect(local(phone)).toBeUndefined();
  expect(remote("q")!.project).toMatchObject({ name: "Kept", progress: { [CAST_ON]: { done: true } } });
  expect(phone.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
});

test("a pattern deleted elsewhere comes back for a project started on this device", async () => {
  const store = await ready(open());
  await store.importPattern(scarf());
  await store.syncNow();
  server.patterns.clear();
  await store.saveProject(project());
  await store.syncNow();
  expect(server.patterns.size).toBe(1);
  expect(remote()).toBeDefined();
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
});

test("a refused delete is undone", async () => {
  const phone = await ready(open("phone"));
  await phone.importPattern(scarf());
  await phone.syncNow();
  const tablet = await ready(open("tablet"));
  await tablet.syncNow();
  await tablet.saveProject(project());
  await tablet.syncNow();

  await phone.deletePattern("fjord-scarf");
  await phone.syncNow();
  expect(phone.getSnapshot().sync).toMatchObject({ state: "error", pending: 0, message: expect.stringMatching(/could not delete/) });
  expect(versions(phone)).toEqual([1]);
  expect(local(phone)).toBeDefined();
});

test("two devices import different content as the same version: both are kept", async () => {
  const phone = await ready(open("phone"));
  await phone.importPattern(scarf({ name: "Phone" }));
  await phone.syncNow();
  server.offline = true;
  const laptop = await ready(open("laptop"));
  await laptop.importPattern(scarf({ name: "Laptop" }));
  await laptop.saveProject(project());
  await laptop.setProgress("p", MAIN, { row: 2 });
  server.offline = false;
  await laptop.syncNow();
  expect(versions(laptop)).toEqual([1, 2]);
  expect(server.patterns.get("fjord-scarf/1")!.pattern.name).toBe("Phone");
  expect(server.patterns.get("fjord-scarf/2")!.pattern.name).toBe("Laptop");
  expect(remote()!.project).toMatchObject({ patternVersion: 2, progress: { [MAIN]: { row: 2 } } });
  expect(laptop.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
});

test.each([
  ["a redirect", () => new Response(null, { status: 302, headers: { Location: "https://login.example" } })],
  ["401", () => new Response("Unauthorized", { status: 401 })],
  ["a login page", () => new Response("<html>", { status: 200, headers: { "Content-Type": "text/html" } })],
])("an expired login answering with %s changes nothing", async (_, answer) => {
  const store = await withProject();
  await store.setProgress("p", MAIN, { row: 8 });
  server.intercept = answer;
  await store.syncNow();
  expect(store.getSnapshot().sync).toEqual({ state: "error", pending: 1, message: "Sign in again to sync" });
  expect(progress(store)?.[MAIN]?.row).toBe(8);
  server.intercept = undefined;
  await store.syncNow();
  expect(remote()!.project.progress?.[MAIN]?.row).toBe(8);
});

test("a 404 that does not come from the app is not taken for a deleted project", async () => {
  const store = await withProject();
  await store.setProgress("p", MAIN, { row: 8 });
  server.intercept = () => new Response("not found", { status: 404, headers: { "Content-Type": "text/html" } });
  await store.syncNow();
  expect(store.getSnapshot().sync).toMatchObject({ state: "error", pending: 1 });
  expect(progress(store)?.[MAIN]?.row).toBe(8);
});

test("two tabs see each other's changes and do not undo them", async () => {
  const one = await withProject();
  const two = await ready(open());
  await Promise.all([
    one.setProgress("p", CAST_ON, { done: true }),
    two.setProgress("p", MAIN, { row: 3 }),
    one.saveProject(project({ name: "Tab one" })),
  ]);
  for (const tab of [one, two])
    await vi.waitFor(() => expect(local(tab)!.project).toMatchObject({ name: "Tab one", progress: { [CAST_ON]: { done: true }, [MAIN]: { row: 3 } } }));

  await two.syncNow();
  await vi.waitFor(() => expect(one.getSnapshot().sync.pending).toBe(0));
  expect(remote()!.project).toMatchObject({ name: "Tab one", progress: { [CAST_ON]: { done: true }, [MAIN]: { row: 3 } } });
});

test("saving a project that cannot work is refused right away", async () => {
  const store = await withProject();
  await expect(store.saveProject(project({ size: "XXXL" }))).rejects.toThrow(/size/);
  await expect(store.saveProject(project({ patternVersion: 9 }))).rejects.toThrow(/not on this device/);
  await expect(store.setProgress("nope", MAIN, { row: 1 })).rejects.toThrow(/deleted/);
  expect(store.getSnapshot().sync.pending).toBe(0);
});

test("a change that cannot be stored is reported and taken back", async () => {
  const store = await withProject();
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  await expect(store.setProgress("p", MAIN, { row: 1 })).rejects.toThrow("Full");
  expect(progress(store)).toEqual({});
  await store.setProgress("p", MAIN, { row: 2 });
  expect(progress(store)?.[MAIN]?.row).toBe(2);
});

test("after a server lost its data, the latest progress of all devices wins", async () => {
  const phone = await withProject("phone");
  const tablet = await ready(open("tablet"));
  await tablet.syncNow();
  await phone.setProgress("p", MAIN, { row: 10 });
  await new Promise((r) => setTimeout(r, 5));
  await tablet.setProgress("p", MAIN, { row: 50 });
  await tablet.syncNow();
  await new Promise((r) => setTimeout(r, 5));
  await phone.saveProject(project({ name: "Renamed" }));

  server.patterns.clear();
  server.projects.clear();
  server.database = "second";
  for (const device of [phone, phone, tablet, tablet, phone]) await device.syncNow();
  for (const record of [remote(), local(phone), local(tablet)]) expect(record!.project).toMatchObject({ name: "Renamed", progress: { [MAIN]: { row: 50 } } });
});

test("a server that lost its data gets everything back", async () => {
  const store = await withProject();
  await store.setProgress("p", MAIN, { row: 7 });
  await store.syncNow();
  const before = local(store);

  server.patterns.clear();
  server.projects.clear();
  server.database = "second";
  await store.syncNow();
  expect(local(store)).toEqual(before);
  await store.syncNow();
  expect(store.getSnapshot().sync).toEqual({ state: "synced", pending: 0 });
  expect(remote()).toMatchObject({ project: before!.project });
  expect(server.patterns.size).toBe(1);
});
