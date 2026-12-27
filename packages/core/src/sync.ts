// What the app and the server exchange, and how two copies of a project are merged.
import type { Pattern, Project, StepProgress } from "./types.ts";

export interface StoredPattern {
  pattern: Pattern;
  importedAt: string;
}

/** A project plus when each piece last changed. All times are `new Date().toISOString()`. */
export interface ProjectRecord {
  project: Project;
  /** When anything except progress last changed. */
  settingsAt: string;
  /** Per progress key. */
  progressAt: Record<string, string>;
}

/** GET /api/state */
export interface ServerState {
  /** Made with the database. Another id means that the server lost its data, not that you deleted everything on another device. */
  database: string;
  /** Every stored version of every pattern. */
  patterns: StoredPattern[];
  projects: ProjectRecord[];
}

/** PATCH /api/projects/:id/progress. Undo is a newer entry such as { done: false }. */
export type ProgressPatch = Record<string, StepProgress & { at: string }>;

/** PUT /api/projects/:id */
export interface ProjectUpdate {
  project: Project;
  at: string;
  /** When each step in project.progress changed. Without it that counts as changed at `at`. */
  progressAt?: Record<string, string>;
}

/** Per step, the latest change wins. Ties keep what is already there. */
export function mergeProgress(record: ProjectRecord, patch: ProgressPatch): ProjectRecord {
  const progress = { ...record.project.progress };
  const progressAt = { ...record.progressAt };
  for (const [key, { at, ...step }] of Object.entries(patch)) {
    if (progressAt[key] !== undefined && progressAt[key] >= at) continue;
    progress[key] = step;
    progressAt[key] = at;
  }
  return { ...record, project: { ...record.project, progress }, progressAt };
}

/** Everything except progress: the latest change wins. Progress in the update only counts for a new project. */
export function mergeSettings(record: ProjectRecord | undefined, { project, at, progressAt: times }: ProjectUpdate): ProjectRecord {
  if (!record) {
    const progressAt = Object.fromEntries(Object.keys(project.progress ?? {}).map((k) => [k, times?.[k] ?? at]));
    return { project, settingsAt: at, progressAt };
  }
  if (record.settingsAt >= at) return record;
  return { ...record, project: { ...project, progress: record.project.progress }, settingsAt: at };
}

/** Whether two patterns have the same content, ignoring key order. */
export function samePattern(a: Pattern, b: Pattern): boolean {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
}
