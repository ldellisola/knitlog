import { formatProblem, type Problem } from "@knitlog/core";

/** Reads pattern JSON as pasted from a chat: plain, in a Markdown code block, or with words around it. */
export function readJson(text: string): { value: unknown } | { error: string } {
  const candidates = [text, /```[a-z]*\s*\n([\s\S]*?)\n\s*```/i.exec(text)?.[1], text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)];
  let reason = "";
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;
    try {
      const value: unknown = JSON.parse(candidate);
      if (value !== null && typeof value === "object" && !Array.isArray(value)) return { value };
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
  }
  if (!text.includes("{")) return { error: "There is no pattern in this text. It should be JSON, starting with {." };
  return { error: `This is not complete JSON, so it cannot be read. Was all of it copied? (${reason || "it is not a single pattern"})` };
}

export interface ProblemGroup {
  title: string;
  problems: Problem[];
}

/** By part, chart or section of the file, in the order found. */
export function groupProblems(problems: Problem[], input: unknown): ProblemGroup[] {
  const parts = (input as { parts?: unknown }).parts;
  const partName = (find: (p: { id?: unknown }, i: number) => boolean) => {
    const name = Array.isArray(parts) ? (parts.find(find) as { name?: unknown } | undefined)?.name : undefined;
    return typeof name === "string" ? name : undefined;
  };
  const groups = new Map<string, Problem[]>();
  for (const problem of problems) {
    const [head = "", index] = problem.where.replace(/^\//, "").split("/");
    let title = head;
    if (head === "") title = "The file";
    else if (problem.where.startsWith("/parts/")) title = partName((_, i) => i === Number(index)) ?? `Part ${Number(index) + 1}`;
    else title = partName((p) => p?.id === head) ?? head.charAt(0).toUpperCase() + head.slice(1);
    groups.set(title, [...(groups.get(title) ?? []), problem]);
  }
  return [...groups].map(([title, list]) => ({ title, problems: list }));
}

export function problemsForClaude(problems: Problem[], input: unknown): string {
  const name = (input as { name?: unknown }).name;
  return [
    `Knitlog could not import ${typeof name === "string" ? `the pattern "${name}"` : "this pattern"}. Please correct these problems and give me the whole file again:`,
    "",
    ...problems.map((p) => `- ${formatProblem(p)}`),
  ].join("\n");
}
