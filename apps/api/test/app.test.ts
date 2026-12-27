import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pattern, Problem, Project, ProjectRecord, ServerState } from "@knitlog/core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { openDatabase, type Database } from "../src/db.ts";

const example = (name: string) => JSON.parse(readFileSync(new URL(`../../../examples/${name}`, import.meta.url), "utf8"));
const pattern: Pattern = example("fjord-scarf.pattern.json");
const project: Project = example("fjord-scarf.project.json");
const patternUrl = "/api/patterns/fjord-scarf/1";
const projectUrl = "/api/projects/my-fjord-scarf";
const progressUrl = `${projectUrl}/progress`;
const main = "scarf#1/main";
const [t1, t2, t3] = ["2026-01-01T10:00:00.000Z", "2026-01-01T11:00:00.000Z", "2026-01-01T12:00:00.000Z"];

let db: Database;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = openDatabase(":memory:");
  app = createApp(db);
});
afterEach(() => {
  db.$client.close();
});

const send = (method: string, url: string, body: unknown, type = "application/json") =>
  app.request(url, { method, headers: { "Content-Type": type }, body: typeof body === "string" ? body : JSON.stringify(body) });
const put = (url: string, body: unknown) => send("PUT", url, body);
const patch = (body: unknown) => send("PATCH", progressUrl, body);
const remove = (url: string) => app.request(url, { method: "DELETE" });
const state = async () => (await (await app.request("/api/state")).json()) as ServerState;
const problems = async (response: Response): Promise<Problem[]> => {
  expect(response.status).toBe(422);
  return ((await response.json()) as { problems: Problem[] }).problems;
};
const record = async (response: Response): Promise<ProjectRecord> => {
  expect(response.status).toBe(200);
  return (await response.json()) as ProjectRecord;
};

describe("patterns", () => {
  test("stores a pattern once, however often it is sent", async () => {
    const first = await (await put(patternUrl, pattern)).json();
    expect(first).toEqual({ pattern, importedAt: expect.any(String) });
    const reordered = Object.fromEntries(Object.entries(pattern).reverse());
    expect(await (await put(patternUrl, reordered)).json()).toEqual(first);
    expect(await state()).toMatchObject({ patterns: [first], projects: [] });
  });

  test("keeps versions side by side and refuses to change one", async () => {
    await put(patternUrl, pattern);
    expect((await put(patternUrl, { ...pattern, name: "Other" })).status).toBe(409);
    expect((await put("/api/patterns/fjord-scarf/2", { ...pattern, version: 2, name: "Other" })).status).toBe(200);
    expect((await state()).patterns.map((s) => s.pattern.name)).toEqual([pattern.name, "Other"]);
  });

  test("reports problems and addresses that do not match", async () => {
    expect(await problems(await put(patternUrl, null))).not.toHaveLength(0);
    expect(await problems(await put(patternUrl, { ...pattern, background: "nope" }))).toMatchObject([{ where: "background" }]);
    expect(await problems(await put("/api/patterns/other/01", pattern))).toMatchObject([{ where: "id" }, { where: "version" }]);
    expect((await state()).patterns).toEqual([]);
  });

  test("deletes all versions, but not while a project uses one", async () => {
    await put(patternUrl, pattern);
    await put("/api/patterns/fjord-scarf/2", { ...pattern, version: 2 });
    await put(projectUrl, { project, at: t1 });
    expect((await remove("/api/patterns/fjord-scarf")).status).toBe(409);
    expect((await state()).patterns).toHaveLength(2);

    expect((await remove(projectUrl)).status).toBe(204);
    expect((await remove(projectUrl)).status).toBe(204);
    expect((await remove("/api/patterns/fjord-scarf")).status).toBe(204);
    expect((await remove("/api/patterns/fjord-scarf")).status).toBe(204);
    expect(await state()).toMatchObject({ patterns: [], projects: [] });
  });
});

describe("projects", () => {
  beforeEach(async () => {
    await put(patternUrl, pattern);
  });

  test("needs its pattern version", async () => {
    expect((await put(projectUrl, { project: { ...project, patternVersion: 2 }, at: t1 })).status).toBe(409);
    expect((await state()).projects).toEqual([]);
  });

  test("the latest settings win and progress is kept", async () => {
    const created = await record(await put(projectUrl, { project, at: t2 }));
    expect(created).toMatchObject({ project, settingsAt: t2, progressAt: { [main]: t2 } });
    expect(await record(await put(projectUrl, { project: { ...project, name: "Old" }, at: t1 }))).toEqual(created);

    const renamed = await record(await put(projectUrl, { project: { ...project, name: "New", progress: {} }, at: t3 }));
    expect(renamed.project).toEqual({ ...project, name: "New" });
    expect((await state()).projects).toEqual([renamed]);
  });

  test("a project sent again keeps the time of each step", async () => {
    const created = await record(await put(projectUrl, { project, at: t3, progressAt: { [main]: t1 } }));
    expect(created.progressAt).toMatchObject({ [main]: t1, "scarf#1/cast-on": t3 });
    await remove(projectUrl);
    expect(await problems(await put(projectUrl, { project, at: t3, progressAt: { [main]: "yesterday" } }))).toMatchObject([{ where: `${main} at` }]);
  });

  test("can move to a version without a step that has progress", async () => {
    await put(projectUrl, { project, at: t1 });
    const next = structuredClone(pattern);
    next.version = 2;
    next.parts[0]!.steps[0]!.id = "begin";
    expect((await put("/api/patterns/fjord-scarf/2", next)).status).toBe(200);
    const moved = await record(await put(projectUrl, { project: { ...project, patternVersion: 2 }, at: t2 }));
    expect(moved.project.patternVersion).toBe(2);
    expect((await patch({ [main]: { row: 20, at: t2 } })).status).toBe(200);
  });

  test("refuses what is wrong, but only warns about broken numbers", async () => {
    expect(await problems(await put(projectUrl, { project: { ...project, size: "XXL" }, at: t1 }))).toMatchObject([{ where: "size" }]);
    expect(await problems(await put(projectUrl, { project: { ...project, progress: { "scarf#2/main": {} } }, at: t1 }))).toMatchObject([{ where: "progress" }]);
    expect(await problems(await put("/api/projects/other", { project, at: t1 }))).toMatchObject([{ where: "id" }]);
    for (const body of [null, [], {}, { project: null }, { project: { id: project.id }, at: t1 }]) await problems(await put(projectUrl, body));
    const overrides = [{ part: "scarf", step: "cast-on", field: "stitchCount", value: 1 }];
    await record(await put(projectUrl, { project: { ...project, overrides }, at: t1 }));
    await record(await patch({ [main]: { row: 15, at: t2 } }));
  });

  test("merges progress per step", async () => {
    await put(projectUrl, { project, at: t1 });
    await patch({ [main]: { row: 20, at: t3 } });
    const body = { [main]: { row: 10, at: t2 }, "scarf#1/cast-on": { done: false, at: t2 } };
    const merged = await record(await patch(body));
    expect(merged.project.progress).toEqual({ ...project.progress, [main]: { row: 20 }, "scarf#1/cast-on": { done: false } });
    expect(merged.progressAt).toMatchObject({ [main]: t3, "scarf#1/cast-on": t2 });
    expect(await record(await patch(body))).toEqual(merged);
    expect((await state()).projects).toEqual([merged]);
  });

  test("refuses bad progress as a whole", async () => {
    await put(projectUrl, { project, at: t1 });
    const before = await state();
    const good = { "scarf#1/cast-on": { done: false, at: t2 } };
    for (const bad of [
      { "scarf#1/nope": { row: 1, at: t2 } },
      { "no key": { row: 1, at: t2 } },
      { [main]: { row: -1, at: t2 } },
      { [main]: { rows: 1, at: t2 } },
      { [main]: { row: 1 } },
      { [main]: null },
    ])
      await problems(await patch({ ...good, ...bad }));
    await problems(await patch([]));
    expect(await state()).toEqual(before);
  });

  test("progress on a missing project is a 404", async () => {
    expect((await patch({ [main]: { row: 1, at: t1 } })).status).toBe(404);
  });

  test("only takes exact times that are not far in the future", async () => {
    await put(projectUrl, { project, at: t1 });
    const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
    for (const at of [undefined, 5, "", "2026-01-01", "2026-01-01T10:00:00Z", "2026-02-30T10:00:00.000Z", "2026-01-01T10:00:00.000+01:00", hours(25)]) {
      expect(await problems(await put(projectUrl, { project, at }))).toMatchObject([{ where: "at" }]);
      expect(await problems(await patch({ [main]: { row: 1, at } }))).toMatchObject([{ where: `${main} at` }]);
    }
    await record(await patch({ [main]: { row: 1, at: hours(23) } }));
  });
});

describe("requests", () => {
  test("only takes JSON of a reasonable size", async () => {
    expect((await send("PUT", patternUrl, pattern, "text/plain")).status).toBe(415);
    expect((await send("PUT", patternUrl, "{")).status).toBe(400);
    const large = JSON.stringify("x".repeat(5 * 1024 * 1024));
    expect((await send("PUT", patternUrl, large)).status).toBe(413);
  });

  test("answers unexpected errors without details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.$client.exec("DROP TABLE projects");
    const response = await app.request("/api/state");
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("projects");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'self'");
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe("web app", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "knitlog-"));
    mkdirSync(join(folder, "web/assets"), { recursive: true });
    writeFileSync(join(folder, "secret.txt"), "secret");
    writeFileSync(join(folder, "web/index.html"), "<p>index</p>");
    writeFileSync(join(folder, "web/sw.js"), "sw");
    writeFileSync(join(folder, "web/assets/app-1a2b.js"), "app");
    app = createApp(db, join(folder, "web"));
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  const get = async (path: string) => {
    const r = await app.request(path);
    return [r.status, await r.text(), r.headers.get("Cache-Control")];
  };

  test("caches only hashed files", async () => {
    expect(await get("/assets/app-1a2b.js")).toEqual([200, "app", "public, max-age=31536000, immutable"]);
    expect(await get("/sw.js")).toEqual([200, "sw", "no-cache"]);
    for (const path of ["/", "/index.html", "/projects/mine", "/assets/old.js"]) expect(await get(path)).toEqual([200, "<p>index</p>", "no-cache"]);
  });

  test("never falls back for the API", async () => {
    for (const path of ["/api", "/api/", "/api/nope"]) {
      const response = await app.request(path);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "Not found" });
    }
  });

  test("stays inside its folder", async () => {
    for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/assets/..%2f..%2fsecret.txt", "/%5c..%5csecret.txt"])
      expect(await get(path)).toEqual([200, "<p>index</p>", "no-cache"]);
  });
});
