import {
  checkPattern,
  mergeProgress,
  mergeSettings,
  samePattern,
  type Pattern,
  type Problem,
  type ProgressPatch,
  type ProjectRecord,
  type ProjectUpdate,
  type ServerState,
} from "@knitlog/core";
import { serveStatic } from "@hono/node-server/serve-static";
import { and, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import type { Database } from "./db.ts";
import { patterns, projects, server } from "./schema.ts";
import { checkPatch, checkUpdate, isObject } from "./validate.ts";

const MAX_BODY = 5 * 1024 * 1024;

const SECURITY_HEADERS = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-eval'", // core compiles the JSON schemas in the browser
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const invalid = (c: Context, problems: Problem[]) => c.json({ problems }, 422);

const jsonBody = createMiddleware<{ Variables: { body: unknown } }>(async (c, next) => {
  // Also stops forms on other sites, which cannot send this type.
  if (!/^application\/json\s*(;|$)/i.test(c.req.header("Content-Type") ?? ""))
    return c.json({ error: "Send the body as application/json" }, 415);
  const text = await c.req.text();
  try {
    c.set("body", JSON.parse(text));
  } catch {
    return c.json({ error: "The body is not valid JSON" }, 400);
  }
  await next();
});

/** webRoot is the folder with the built web app. */
export function createApp(db: Database, webRoot?: string) {
  const app = new Hono();

  app.use(async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.header(name, value);
  });
  app.onError((error, c) => {
    console.error(`${c.req.method} ${c.req.path}`, error);
    return c.json({ error: "Something went wrong on the server" }, 500);
  });

  app.route("/api", createApi(db));

  if (webRoot) {
    const onFound = (_path: string, c: Context) => {
      c.header("Cache-Control", c.req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
    };
    app.use(serveStatic({ root: webRoot, onFound }));
    app.use(serveStatic({ root: webRoot, path: "index.html", onFound: (_path, c) => c.header("Cache-Control", "no-cache") }));
  }
  app.notFound((c) => c.text("Not found", 404));
  return app;
}

function createApi(db: Database) {
  const api = new Hono();
  type Queries = Pick<Database, "select">;

  const findPattern = (tx: Queries, id: string, version: number) =>
    tx
      .select({ pattern: patterns.pattern, importedAt: patterns.importedAt })
      .from(patterns)
      .where(and(eq(patterns.id, id), eq(patterns.version, version)))
      .get();
  const findProject = (tx: Queries, id: string) => tx.select().from(projects).where(eq(projects.id, id)).get()?.record;

  api.use(async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  api.use(bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: "The body is larger than 5 MB" }, 413) }));

  api.get("/health", (c) => {
    db.select({ id: patterns.id }).from(patterns).limit(1).get();
    return c.json({ ok: true });
  });

  api.get("/state", (c) => {
    const state: ServerState = {
      database: db.select().from(server).get()!.id,
      patterns: db
        .select({ pattern: patterns.pattern, importedAt: patterns.importedAt })
        .from(patterns)
        .orderBy(patterns.id, patterns.version)
        .all(),
      projects: db
        .select({ record: projects.record })
        .from(projects)
        .orderBy(projects.id)
        .all()
        .map((p) => p.record),
    };
    return c.json(state);
  });

  api.put("/patterns/:id/:version", jsonBody, (c) => {
    const body = c.var.body;
    const problems = checkPattern(body);
    if (problems.length) return invalid(c, problems);

    const pattern = body as Pattern;
    const { id, version } = c.req.param();
    if (pattern.id !== id) problems.push({ where: "id", message: `is "${pattern.id}", but the address says "${id}"` });
    if (String(pattern.version) !== version) problems.push({ where: "version", message: `is ${pattern.version}, but the address says ${version}` });
    if (problems.length) return invalid(c, problems);

    return db.transaction(
      (tx) => {
        const stored = findPattern(tx, pattern.id, pattern.version);
        if (stored && !samePattern(stored.pattern, pattern))
          return c.json({ error: `Version ${version} of "${id}" is already stored with different content` }, 409);
        if (stored) return c.json(stored);
        const importedAt = new Date().toISOString();
        tx.insert(patterns).values({ id: pattern.id, version: pattern.version, importedAt, pattern }).run();
        return c.json({ pattern, importedAt });
      },
      { behavior: "immediate" },
    );
  });

  api.delete("/patterns/:id", (c) => {
    const id = c.req.param("id");
    return db.transaction(
      (tx) => {
        const user = tx.select({ id: projects.id }).from(projects).where(eq(projects.patternId, id)).get();
        if (user) return c.json({ error: `The project "${user.id}" uses this pattern` }, 409);
        tx.delete(patterns).where(eq(patterns.id, id)).run();
        return c.body(null, 204);
      },
      { behavior: "immediate" },
    );
  });

  api.put("/projects/:id", jsonBody, (c) => {
    const body = c.var.body;
    const id = c.req.param("id");
    if (!isObject(body) || !isObject(body.project)) return invalid(c, [{ where: "project", message: "is missing" }]);
    const { at, project, progressAt } = body;
    if (project.id !== id) return invalid(c, [{ where: "id", message: `is ${JSON.stringify(project.id)}, but the address says "${id}"` }]);
    const { patternId, patternVersion } = project;
    if (typeof patternId !== "string" || typeof patternVersion !== "number")
      return invalid(c, [{ where: "project", message: "needs a patternId and a patternVersion" }]);

    return db.transaction(
      (tx) => {
        const pattern = findPattern(tx, patternId, patternVersion)?.pattern;
        if (!pattern) return c.json({ error: `Version ${patternVersion} of the pattern "${patternId}" is not stored` }, 409);
        const existing = findProject(tx, id);
        // Merging ignores progress for a known project, so it must not be refused either: after a
        // change of pattern version it can name steps that no longer exist.
        const { progress: _, ...settings } = project;
        const problems = existing ? checkUpdate(pattern, settings, at) : checkUpdate(pattern, project, at, progressAt);
        if (problems.length) return invalid(c, problems);

        const record = mergeSettings(existing, { project, at, progressAt } as unknown as ProjectUpdate);
        const row = { patternId: record.project.patternId, patternVersion: record.project.patternVersion, record };
        tx.insert(projects)
          .values({ id, ...row })
          .onConflictDoUpdate({ target: projects.id, set: row })
          .run();
        return c.json(record);
      },
      { behavior: "immediate" },
    );
  });

  api.patch("/projects/:id/progress", jsonBody, (c) => {
    const body = c.var.body;
    const id = c.req.param("id");
    if (!isObject(body)) return invalid(c, [{ where: "progress", message: "must be an object" }]);

    return db.transaction(
      (tx) => {
        const existing = findProject(tx, id);
        if (!existing) return c.json({ error: `There is no project "${id}"` }, 404);
        const { patternId, patternVersion } = existing.project;
        const problems = checkPatch(findPattern(tx, patternId, patternVersion)!.pattern, existing, body);
        if (problems.length) return invalid(c, problems);

        const record: ProjectRecord = mergeProgress(existing, body as ProgressPatch);
        tx.update(projects).set({ record }).where(eq(projects.id, id)).run();
        return c.json(record);
      },
      { behavior: "immediate" },
    );
  });

  api.delete("/projects/:id", (c) => {
    db.delete(projects).where(eq(projects.id, c.req.param("id"))).run();
    return c.body(null, 204);
  });

  api.all("*", (c) => c.json({ error: "Not found" }, 404));
  return api;
}
