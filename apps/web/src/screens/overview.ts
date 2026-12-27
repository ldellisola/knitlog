import { listSteps, resolvePattern, type Pattern, type Project } from "@knitlog/core";
import { chosenStep } from "../knit/hooks.ts";
import { currentStep } from "../knit/steps.ts";
import { copyName, rowWord } from "./words.ts";

export interface Overview {
  done: number;
  total: number;
  /** Absent when everything is done. */
  next?: { part: string; text: string; at?: string };
}

export function overview(project: Project, pattern: Pattern): Overview {
  const resolved = resolvePattern(pattern, project.size, project.overrides);
  const progress = project.progress ?? {};
  const steps = listSteps(resolved);
  const next = currentStep(resolved, progress, chosenStep(project.id));
  const done = steps.filter((s) => progress[s.key]?.done).length;
  if (!next) return { done, total: steps.length };

  const { step } = next;
  const at = progress[next.key];
  const position: string[] = [];
  if (at?.row) position.push(`Next: ${rowWord(step)} ${step.rows ? `${Math.min(at.row + 1, step.rows)} of ${step.rows}` : at.row + 1}`);
  if (at?.count) position.push(`${at.count}${step.repeat ? ` of ${step.repeat.times}` : ""} repeats done`);
  return { done, total: steps.length, next: { part: copyName(resolved.parts.find((p) => p.id === next.part)!, next.copy), text: step.text, at: position.join(", ") || undefined } };
}
