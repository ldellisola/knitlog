// Small wording and value helpers shared by the screens.
import { pick, type Pattern, type PerSize, type Project } from "@knitlog/core";

export const STATUS: Record<Project["status"], string> = {
  planned: "Planned",
  active: "Active",
  paused: "Paused",
  finished: "Finished",
  abandoned: "Abandoned",
};

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const projectName = (project: Project, pattern?: Pattern): string => project.name ?? pattern?.name ?? project.patternId;
export const yarnWeight = (weight: string): string => (weight === "dk" ? "DK" : weight.replace("-", " "));

/** The value for one size, for the fields that resolvePattern leaves alone. */
export function forSize<T>(value: PerSize<T> | undefined, pattern: { sizes: string[] }, size: string): T | undefined {
  return pick(value, pattern.sizes.indexOf(size));
}

/** Today as the user sees it, not in UTC. */
export function today(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

export function withStatus(project: Project, status: Project["status"]): Project {
  const { finishedOn, ...rest } = project;
  return {
    ...rest,
    status,
    ...(status === "active" && !project.startedOn && { startedOn: today() }),
    ...(status === "finished" && { finishedOn: finishedOn ?? today() }),
  };
}

export const ballsNeeded = (metres?: number, metresPerBall?: number): number | undefined =>
  metres && metresPerBall && metresPerBall > 0 ? Math.ceil(metres / metresPerBall) : undefined;

export const rowWord = (step: { worked: "round" | "flat" }): string => (step.worked === "round" ? "round" : "row");

export const copyName = (part: { name: string; make: number }, copy: number): string => (part.make > 1 ? `${part.name} ${copy} of ${part.make}` : part.name);
