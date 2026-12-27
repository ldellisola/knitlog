import { checkProject, isWarning, type Pattern, type Problem, type Project, type ProjectRecord } from "@knitlog/core";

const DAY = 24 * 60 * 60 * 1000;

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Times are compared as strings, so only the exact toISOString form will do. */
function checkTime(value: unknown, where: string): Problem[] {
  const time = typeof value === "string" && /^\d{4}-/.test(value) ? new Date(value) : undefined;
  if (!time || Number.isNaN(time.getTime()) || time.toISOString() !== value)
    return [{ where, message: "must be a UTC time such as 2026-01-31T12:00:00.000Z" }];
  // Accepting it would block every later change until that time.
  if (time.getTime() > Date.now() + DAY) return [{ where, message: `${value} is in the future. Check the clock on this device` }];
  return [];
}

/** What must be right before a project is stored. Broken numbers are only warnings, which the app shows. */
export function checkUpdate(pattern: Pattern, project: unknown, at: unknown, progressAt: unknown = {}): Problem[] {
  const times = isObject(progressAt)
    ? Object.entries(progressAt).flatMap(([key, time]) => checkTime(time, `${key} at`))
    : [{ where: "progressAt", message: "must be an object" }];
  return [...checkTime(at, "at"), ...times, ...checkProject(pattern, project).filter((p) => !isWarning(p))];
}

export function checkPatch(pattern: Pattern, record: ProjectRecord, patch: Record<string, unknown>): Problem[] {
  const problems: Problem[] = [];
  const progress: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(patch)) {
    if (!isObject(entry)) {
      problems.push({ where: key, message: "must be an object" });
      continue;
    }
    const { at, ...step } = entry;
    problems.push(...checkTime(at, `${key} at`));
    progress[key] = step;
  }
  const { overrides: _, ...project } = record.project;
  return [...problems, ...checkProject(pattern, { ...project, progress } as Project).filter((p) => !isWarning(p))];
}
