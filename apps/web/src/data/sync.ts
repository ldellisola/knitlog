import { formatProblem, type Problem, type ProjectRecord, type ServerState } from "@knitlog/core";
import { Offline, request, SyncBlocked, type Answer } from "./api.ts";
import {
  dropProgress,
  fixTimes,
  inSendOrder,
  patternKey,
  progressPatch,
  projectToSend,
  reconcile,
  renumberPattern,
  requeuePattern,
  settle,
  type Entry,
  type State,
} from "./state.ts";

interface Local {
  state(): State;
  /** Applies a change here and on disk. */
  commit(change: (state: State) => State): Promise<void>;
  /** A time later than anything in the record. */
  timeAfter(record: ProjectRecord): string;
}

export type SyncResult = { state: "synced" | "offline" | "error"; message?: string };

interface Outgoing {
  entries: Entry[];
  method: string;
  path: string;
  body?: unknown;
}

export function createSync(local: Local, fetch: typeof globalThis.fetch) {
  /** Changes the server refused, by entry rev. They stay in the outbox but are not sent again by themselves. */
  const refused = new Map<number, string>();
  /** Deletes the server refused are undone, so only this remains of them. */
  let undone: string | undefined;

  function sendable(): Entry[] {
    const entries = inSendOrder(local.state());
    const blocked = new Set(entries.filter((e) => e.kind === "put-project" && refused.has(e.rev)).map((e) => e.id));
    return entries.filter((e) => !refused.has(e.rev) && !(e.kind === "progress" && blocked.has(e.id)));
  }

  async function push() {
    const oneByOne = new Set<string>();
    const requeued = new Set<string>();
    for (;;) {
      const waiting = sendable();
      const first = waiting[0];
      if (!first) return;
      const entries =
        first.kind === "progress" && !oneByOne.has(first.id) ? waiting.filter((e) => e.kind === "progress" && e.id === first.id) : [first];
      const outgoing = compose(local.state(), entries);
      if (!outgoing) {
        await local.commit((s) => settle(s, entries)); // nothing left to send
        continue;
      }
      const { method, path, body } = outgoing;
      const answer = await request(fetch, method, path, body);

      if (answer.ok) {
        await local.commit((s) => settle(s, entries));
      } else if (first.kind === "delete-pattern" || first.kind === "delete-project") {
        undone = `The server could not delete "${first.id}": ${reason(answer)}`;
        await local.commit((s) => settle(s, entries));
      } else if (first.kind === "progress" && answer.status === 404) {
        await local.commit((s) => dropProgress(s, first.id));
      } else if (first.kind === "put-pattern" && answer.status === 409) {
        await local.commit((s) => renumberPattern(s, first.id, first.version, local.timeAfter));
      } else if (first.kind === "put-project" && answer.status === 409 && !requeued.has(first.id)) {
        requeued.add(first.id);
        const project = local.state().projects.get(first.id)?.project;
        if (project) await local.commit((s) => requeuePattern(s, project.patternId, project.patternVersion));
      } else if (entries.length > 1) {
        oneByOne.add(first.id); // so that one bad step does not hold up the others
      } else {
        refused.set(first.rev, `Could not sync ${describe(local.state(), first)}: ${reason(answer)}. It is still on this device. Change it, or sync again later.`);
      }
    }
  }

  async function pull() {
    const { ok, status, body } = await request(fetch, "GET", "state");
    const server = body as ServerState | undefined;
    if (!ok || !Array.isArray(server?.patterns) || !Array.isArray(server.projects) || !server.database)
      throw new SyncBlocked(`The server gave an unexpected answer (${status}). Check that knitlog is running there.`);
    await local.commit((s) => reconcile(s, server));
  }

  return {
    hasWork: () => sendable().length > 0,

    async run({ retryRefused }: { retryRefused: boolean }): Promise<SyncResult> {
      if (retryRefused) {
        refused.clear();
        undone = undefined;
      }
      try {
        await local.commit((s) => fixTimes(s, Date.now())); // also picks up what other tabs did
        await push();
        await pull();
      } catch (error) {
        if (error instanceof Offline) return { state: "offline" };
        if (error instanceof SyncBlocked) return { state: "error", message: error.message };
        console.error(error);
        return { state: "error", message: "Could not save what came from the server. Check the free space on this device and reload." };
      }
      const revs = new Set([...local.state().outbox.values()].map((e) => e.rev));
      for (const rev of refused.keys()) if (!revs.has(rev)) refused.delete(rev);
      const message = undone ?? refused.values().next().value;
      return message === undefined ? { state: "synced" } : { state: "error", message };
    },
  };
}

function compose(state: State, entries: Entry[]): Outgoing | undefined {
  const first = entries[0]!;
  const id = encodeURIComponent(first.id);
  switch (first.kind) {
    case "delete-pattern":
      return { entries, method: "DELETE", path: `patterns/${id}` };
    case "delete-project":
      return { entries, method: "DELETE", path: `projects/${id}` };
    case "put-pattern": {
      const stored = state.patterns.get(patternKey(first.id, first.version));
      return stored && { entries, method: "PUT", path: `patterns/${id}/${first.version}`, body: stored.pattern };
    }
    case "put-project": {
      const record = state.projects.get(first.id);
      return record && { entries, method: "PUT", path: `projects/${id}`, body: projectToSend(state, record) };
    }
    case "progress": {
      const record = state.projects.get(first.id);
      const steps = entries.flatMap((e) => (e.kind === "progress" ? [e.step] : []));
      return record && { entries, method: "PATCH", path: `projects/${id}/progress`, body: progressPatch(record, steps) };
    }
  }
}

function describe(state: State, entry: Entry): string {
  if (entry.kind === "put-pattern") return `"${state.patterns.get(patternKey(entry.id, entry.version))?.pattern.name ?? entry.id}"`;
  const project = state.projects.get(entry.id)?.project;
  const pattern = project && state.patterns.get(patternKey(project.patternId, project.patternVersion))?.pattern;
  const name = `"${project?.name ?? pattern?.name ?? entry.id}"`;
  return entry.kind === "progress" ? `your progress on ${name}` : name;
}

function reason({ status, body }: Answer): string {
  const { error, problems } = (body ?? {}) as { error?: string; problems?: Problem[] };
  return problems?.[0] ? formatProblem(problems[0]) : (error ?? `the server answered ${status}`);
}
