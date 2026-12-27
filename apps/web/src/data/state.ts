// Everything kept on the device, and every way it can change, as plain functions.
// A State is never modified: a function returns the same State when nothing changed.
import {
  checkProject,
  formatProblem,
  isWarning,
  mergeProgress,
  mergeSettings,
  samePattern,
  type Pattern,
  type ProgressPatch,
  type Project,
  type ProjectRecord,
  type ProjectUpdate,
  type ServerState,
  type StepProgress,
  type StoredPattern,
} from "@knitlog/core";

/**
 * A change the server does not have yet. It only says what changed: the content is read from
 * the records when sending, so later changes to the same thing need no second entry.
 */
export type Change =
  | { kind: "put-pattern"; id: string; version: number }
  | { kind: "delete-pattern"; id: string }
  | { kind: "put-project"; id: string }
  | { kind: "progress"; id: string; step: string }
  | { kind: "delete-project"; id: string };

/** rev is new each time the same thing changes, so that finishing a request cannot remove a newer change. */
export type Entry = Change & { rev: number };

export interface State {
  patterns: Map<string, StoredPattern>;
  projects: Map<string, ProjectRecord>;
  outbox: Map<string, Entry>;
  /** The server database this copy belongs to, once known. */
  database?: string;
}

export const emptyState = (): State => ({ patterns: new Map(), projects: new Map(), outbox: new Map() });

export const patternKey = (id: string, version: number) => `${id}/${version}`;

function changeKey(c: Change): string {
  if (c.kind === "put-pattern") return `${c.kind}/${c.id}/${c.version}`;
  if (c.kind === "progress") return `${c.kind}/${c.id}/${c.step}`;
  return `${c.kind}/${c.id}`;
}

const queue = (outbox: State["outbox"], change: Change) => new Map(outbox).set(changeKey(change), { ...change, rev: Math.random() });

const without = <T>(map: Map<string, T>, drop: (value: T) => boolean) => new Map([...map].filter(([, value]) => !drop(value)));

const isPending = (state: State, change: Change) => state.outbox.has(changeKey(change));

const versionsOf = (state: State, id: string) =>
  [...state.patterns.values()].filter((s) => s.pattern.id === id).map((s) => s.pattern.version);

export const nextVersion = (state: State, id: string) => Math.max(0, ...versionsOf(state, id)) + 1;

export function addPattern(state: State, pattern: Pattern, importedAt: string): State {
  return {
    ...state,
    patterns: new Map(state.patterns).set(patternKey(pattern.id, pattern.version), { pattern, importedAt }),
    outbox: queue(state.outbox, { kind: "put-pattern", id: pattern.id, version: pattern.version }),
  };
}

export function removePattern(state: State, id: string): State {
  if (!versionsOf(state, id).length) return state;
  if ([...state.projects.values()].some((r) => r.project.patternId === id))
    throw new Error("A project uses this pattern. Delete the project first.");
  return {
    ...state,
    patterns: without(state.patterns, (s) => s.pattern.id === id),
    outbox: queue(without(state.outbox, (e) => e.kind === "put-pattern" && e.id === id), { kind: "delete-pattern", id }),
  };
}

export function saveProject(state: State, project: Project, at: string): State {
  const pattern = state.patterns.get(patternKey(project.patternId, project.patternVersion))?.pattern;
  if (!pattern) throw new Error("This version of the pattern is not on this device.");
  const existing = state.projects.get(project.id);
  const { progress: _, ...settings } = project;
  const problems = checkProject(pattern, existing ? settings : project).filter((p) => !isWarning(p));
  if (problems.length) throw new Error(problems.map(formatProblem).join("\n"));
  return {
    ...state,
    projects: new Map(state.projects).set(project.id, mergeSettings(existing, { project, at })),
    outbox: queue(state.outbox, { kind: "put-project", id: project.id }),
  };
}

export function setProgress(state: State, id: string, step: string, progress: StepProgress, at: string): State {
  const record = state.projects.get(id);
  if (!record) throw new Error("This project was deleted.");
  return {
    ...state,
    projects: new Map(state.projects).set(id, mergeProgress(record, { [step]: { ...progress, at } })),
    outbox: queue(state.outbox, { kind: "progress", id, step }),
  };
}

export function removeProject(state: State, id: string): State {
  if (!state.projects.has(id)) return state;
  return {
    ...state,
    projects: without(state.projects, (r) => r.project.id === id),
    outbox: queue(
      without(state.outbox, (e) => (e.kind === "put-project" || e.kind === "progress") && e.id === id),
      { kind: "delete-project", id },
    ),
  };
}

/**
 * Unsent changes in an order the server accepts. Within one pattern or project a delete is always
 * older than the other changes, because deleting removes those from the outbox.
 */
export function inSendOrder(state: State): Entry[] {
  const rank = (e: Entry): number => {
    const deletedFirst = (patternId: string | undefined) =>
      patternId !== undefined && isPending(state, { kind: "delete-pattern", id: patternId }) ? 3 : 0;
    switch (e.kind) {
      case "delete-project":
        return 0;
      case "put-pattern":
        return 1 + deletedFirst(e.id);
      case "put-project":
        return 2 + deletedFirst(state.projects.get(e.id)?.project.patternId);
      case "delete-pattern":
        return 3;
      case "progress":
        return 6;
    }
  };
  return [...state.outbox.values()].sort((a, b) => rank(a) - rank(b));
}

/** Removes sent entries, unless the same thing changed again in the meantime. */
export function settle(state: State, sent: Entry[]): State {
  const revs = new Set(sent.map((e) => e.rev));
  const outbox = without(state.outbox, (e) => revs.has(e.rev));
  return outbox.size === state.outbox.size ? state : { ...state, outbox };
}

/** The server no longer has this project. Without unsent settings to recreate it, its unsent progress is void. */
export function dropProgress(state: State, id: string): State {
  if (isPending(state, { kind: "put-project", id })) return state;
  return { ...state, outbox: without(state.outbox, (e) => e.kind === "progress" && e.id === id) };
}

/** Another device stored other content as this version, so this copy and the projects waiting with it move to a free one. */
export function renumberPattern(state: State, id: string, version: number, at: (record: ProjectRecord) => string): State {
  const stored = state.patterns.get(patternKey(id, version));
  if (!stored) return state;
  const free = nextVersion(state, id);
  const patterns = new Map(state.patterns);
  patterns.delete(patternKey(id, version));
  let next: State = { ...state, patterns, outbox: without(state.outbox, (e) => e.kind === "put-pattern" && e.id === id && e.version === version) };
  next = addPattern(next, { ...stored.pattern, version: free }, stored.importedAt);
  for (const record of state.projects.values()) {
    const { project } = record;
    if (project.patternId === id && project.patternVersion === version && isPending(state, { kind: "put-project", id: project.id }))
      next = saveProject(next, { ...project, patternVersion: free }, at(record));
  }
  return next;
}

/** Sends a pattern again that another device deleted while this one started a project with it. */
export function requeuePattern(state: State, id: string, version: number): State {
  if (!state.patterns.has(patternKey(id, version)) || isPending(state, { kind: "put-pattern", id, version })) return state;
  return { ...state, outbox: queue(state.outbox, { kind: "put-pattern", id, version }) };
}

/** Sends everything again, to a server that lost its data. */
function requeueAll(state: State): State {
  let { outbox } = state;
  for (const { pattern } of state.patterns.values()) outbox = queue(outbox, { kind: "put-pattern", id: pattern.id, version: pattern.version });
  for (const { project, progressAt } of state.projects.values()) {
    outbox = queue(outbox, { kind: "put-project", id: project.id });
    for (const step of Object.keys(progressAt)) outbox = queue(outbox, { kind: "progress", id: project.id, step });
  }
  return { ...state, outbox };
}

/** Takes over what the server has, keeping every change that is still in the outbox. */
export function reconcile(state: State, server: ServerState): State {
  if (state.database !== server.database) state = { ...(state.database === undefined ? state : requeueAll(state)), database: server.database };
  const known = new Set(server.patterns.map((s) => patternKey(s.pattern.id, s.pattern.version)));
  for (const { project } of state.projects.values())
    if (isPending(state, { kind: "put-project", id: project.id }) && !known.has(patternKey(project.patternId, project.patternVersion)))
      state = requeuePattern(state, project.patternId, project.patternVersion);

  const patterns = new Map<string, StoredPattern>();
  for (const stored of server.patterns) {
    const { id, version } = stored.pattern;
    if (isPending(state, { kind: "delete-pattern", id })) continue;
    const local = state.patterns.get(patternKey(id, version));
    const same = local?.importedAt === stored.importedAt && samePattern(local.pattern, stored.pattern);
    patterns.set(patternKey(id, version), same ? local : stored);
  }
  for (const [key, local] of state.patterns)
    if (isPending(state, { kind: "put-pattern", id: local.pattern.id, version: local.pattern.version })) patterns.set(key, local);

  const projects = new Map<string, ProjectRecord>();
  for (const record of server.projects) {
    const { id } = record.project;
    if (isPending(state, { kind: "delete-project", id })) continue;
    const local = state.projects.get(id);
    const merged = local ? withPending(state, record, local) : record;
    projects.set(id, local && JSON.stringify(local) === JSON.stringify(merged) ? local : merged);
  }
  for (const [id, local] of state.projects)
    if (!projects.has(id) && isPending(state, { kind: "put-project", id })) projects.set(id, local);

  const outbox = without(state.outbox, (e) => {
    if (e.kind !== "progress") return false;
    const project = projects.get(e.id)?.project;
    return !project || !hasStep(patterns, project, e.step);
  });

  const next: State = {
    ...state,
    patterns: sameEntries(state.patterns, patterns) ? state.patterns : patterns,
    projects: sameEntries(state.projects, projects) ? state.projects : projects,
    outbox: outbox.size === state.outbox.size ? state.outbox : outbox,
  };
  return next.patterns === state.patterns && next.projects === state.projects && next.outbox === state.outbox ? state : next;
}

function withPending(state: State, server: ProjectRecord, local: ProjectRecord): ProjectRecord {
  const { id } = local.project;
  const record = isPending(state, { kind: "put-project", id })
    ? mergeSettings(server, { project: local.project, at: local.settingsAt })
    : server;
  const steps = [...state.outbox.values()].flatMap((e) => (e.kind === "progress" && e.id === id ? [e.step] : []));
  return steps.length ? mergeProgress(record, progressPatch(local, steps)) : record;
}

export const progressPatch = (record: ProjectRecord, steps: string[]): ProgressPatch =>
  Object.fromEntries(steps.map((step) => [step, { ...record.project.progress?.[step], at: record.progressAt[step]! }]));

/** False once the project has moved to a pattern version without this step. */
function hasStep(patterns: State["patterns"], project: Project, step: string): boolean {
  const pattern = patterns.get(patternKey(project.patternId, project.patternVersion))?.pattern;
  return !pattern || !checkProject(pattern, { ...project, progress: { [step]: {} } }).some((p) => p.where === "progress");
}

/** The project as the server should store it if it is new there: without progress on steps of an older pattern version. */
export function projectToSend(state: State, { project, settingsAt, progressAt }: ProjectRecord): ProjectUpdate {
  const known = <T>(steps: Record<string, T> = {}) => Object.fromEntries(Object.entries(steps).filter(([step]) => hasStep(state.patterns, project, step)));
  return { project: { ...project, progress: known(project.progress) }, at: settingsAt, progressAt: known(progressAt) };
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * The server refuses times more than a day ahead, so unsent ones were made while this clock was wrong. They get
 * the present time. What the server did accept counts as present too, in case this clock is behind instead.
 */
export function fixTimes(state: State, now: number): State {
  let { projects, outbox } = state;
  for (const [id, record] of state.projects) {
    const settings: Change = { kind: "put-project", id };
    const progress = (step: string): Change => ({ kind: "progress", id, step });
    const sent = Object.entries(record.progressAt).flatMap(([step, at]) => (isPending(state, progress(step)) ? [] : [at]));
    if (!isPending(state, settings)) sent.push(record.settingsAt);
    const present = Math.max(now, ...sent.map((at) => Date.parse(at) + 1));
    const ahead = (at: string) => Date.parse(at) > present + DAY;

    const time = new Date(present).toISOString();
    const fixed = { ...record, progressAt: { ...record.progressAt } };
    const changes: Change[] = [];
    if (ahead(record.settingsAt)) {
      fixed.settingsAt = time;
      changes.push(settings);
    }
    for (const [step, at] of Object.entries(record.progressAt))
      if (ahead(at)) {
        fixed.progressAt[step] = time;
        changes.push(progress(step));
      }
    if (!changes.length) continue;
    projects = new Map(projects).set(id, fixed);
    for (const c of changes) if (isPending(state, c)) outbox = queue(outbox, c);
  }
  return projects === state.projects ? state : { ...state, projects, outbox };
}

const sameEntries = <T>(a: Map<string, T>, b: Map<string, T>) => a.size === b.size && [...b].every(([key, value]) => a.get(key) === value);
