import { checkPattern, checkProject, isWarning, mergeProgress, mergeSettings, samePattern, type Pattern, type ProgressPatch, type ProjectRecord, type ProjectUpdate, type StoredPattern } from "@knitlog/core";

/** The API of docs/architecture.md in memory, plus ways to make it misbehave. */
export class FakeServer {
  patterns = new Map<string, StoredPattern>();
  projects = new Map<string, ProjectRecord>();
  database = "first";
  /** Every request that arrived, such as "PUT projects/p". */
  log: string[] = [];
  offline = false;
  /** Answers instead of the API when it returns something. */
  intercept: ((method: string, path: string) => Response | undefined | Promise<Response | undefined>) | undefined;
  /** Runs after the API did its work, before the answer is delivered. */
  beforeAnswer: ((method: string, path: string) => void | Promise<void>) | undefined;

  /** Refuses later times, as the API does. */
  refuseAfter: () => number = () => Infinity;
  private tooLate = (at: string) => Date.parse(at) > this.refuseAfter();

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    if (this.offline) throw new TypeError("Failed to fetch");
    const method = init.method ?? "GET";
    const path = String(input).replace(/^\/api\//, "");
    this.log.push(`${method} ${path}`);
    const answer = (await this.intercept?.(method, path)) ?? this.handle(method, path, init.body ? JSON.parse(init.body as string) : undefined);
    await this.beforeAnswer?.(method, path);
    return answer;
  };

  private handle(method: string, path: string, body: unknown): Response {
    const [kind, id = "", rest] = path.split("/");
    if (kind === "state") return json(200, { database: this.database, patterns: [...this.patterns.values()], projects: [...this.projects.values()] });

    if (kind === "patterns" && method === "PUT") {
      const pattern = body as Pattern;
      const problems = checkPattern(pattern);
      if (problems.length) return json(422, { problems });
      const stored = this.patterns.get(`${id}/${rest}`);
      if (stored && !samePattern(stored.pattern, pattern)) return json(409, { error: "Different content" });
      const result = stored ?? { pattern, importedAt: new Date().toISOString() };
      this.patterns.set(`${id}/${rest}`, result);
      return json(200, result);
    }
    if (kind === "patterns") {
      if ([...this.projects.values()].some((r) => r.project.patternId === id)) return json(409, { error: "A project uses this pattern" });
      for (const [key, s] of this.patterns) if (s.pattern.id === id) this.patterns.delete(key);
      return new Response(null, { status: 204 });
    }

    const record = this.projects.get(id);
    if (method === "DELETE") {
      this.projects.delete(id);
      return new Response(null, { status: 204 });
    }
    if (method === "PUT") {
      const update = body as ProjectUpdate;
      const { project } = update;
      if (this.tooLate(update.at)) return json(422, { problems: [{ where: "at", message: "is in the future" }] });
      const pattern = this.patterns.get(`${project.patternId}/${project.patternVersion}`)?.pattern;
      if (!pattern) return json(409, { error: "The pattern is not stored" });
      const problems = checkProject(pattern, record ? { ...project, progress: {} } : project).filter((p) => !isWarning(p));
      if (problems.length) return json(422, { problems });
      this.projects.set(id, mergeSettings(record, update));
    } else {
      if (!record) return json(404, { error: "Gone" });
      const { patternId, patternVersion } = record.project;
      const pattern = this.patterns.get(`${patternId}/${patternVersion}`)!.pattern;
      const patch = body as ProgressPatch;
      if (Object.values(patch).some((p) => this.tooLate(p.at))) return json(422, { problems: [{ where: "at", message: "is in the future" }] });
      const progress = Object.fromEntries(Object.entries(patch).map(([key, { at: _, ...step }]) => [key, step]));
      const problems = checkProject(pattern, { ...record.project, progress }).filter((p) => !isWarning(p));
      if (problems.length) return json(422, { problems });
      this.projects.set(id, mergeProgress(record, patch));
    }
    return json(200, this.projects.get(id));
  }
}

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
