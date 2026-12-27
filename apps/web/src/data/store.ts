import { checkPattern, samePattern, type Pattern, type ProjectRecord } from "@knitlog/core";
import { openDatabase, type Loaded } from "./db.ts";
import { openJournal } from "./journal.ts";
import { addPattern, emptyState, fixTimes, nextVersion, patternKey, removePattern, removeProject, saveProject, setProgress, type State } from "./state.ts";
import { createSync } from "./sync.ts";
import type { DataStore, ImportResult, Snapshot, SyncStatus } from "./types.ts";

export interface StoreOptions {
  /** Also separates the tabs' lock and channel. */
  name?: string;
  fetch?: typeof globalThis.fetch;
  /** Wait after a change before sending it, so that a burst of taps becomes one request. */
  delay?: number;
}

export interface LocalStore extends DataStore {
  /** Stops syncing and closes the database. */
  close(): void;
}

const POLL = 60_000;
const FIRST_RETRY = 2_000;

/** A change that shows on screen but is not on disk yet. */
interface Queued {
  change: (state: State) => State;
  /** The last run, so that running it again on the same state gives the very same result. */
  from?: State;
  to?: State;
  error?: unknown;
  resolve(): void;
  reject(error: unknown): void;
}

export function createStore({ name = "knitlog", fetch = (...args) => globalThis.fetch(...args), delay = 500 }: StoreOptions = {}): LocalStore {
  const db = openDatabase(name);
  const journal = openJournal(name);
  const channel = new BroadcastChannel(name);
  const listeners = new Set<() => void>();
  const closing = new AbortController();

  let stored: Loaded | undefined;
  let queue: Queued[] = [];
  let view = emptyState();
  /** The view the snapshot was made from. */
  let shown = view;
  let status: Pick<SyncStatus, "state" | "message"> = { state: "syncing" };
  let snapshot: Snapshot = { ready: false, patterns: [], projects: [], sync: { state: "syncing", pending: 0 } };

  function publish() {
    view = queue.reduce((state, q) => {
      try {
        return applyQueued(q, state);
      } catch {
        return state; // reported when it is written
      }
    }, stored?.state ?? view);

    const pending = view.outbox.size;
    const state = status.state === "synced" && pending > 0 ? "syncing" : status.state;
    const old = snapshot;
    const same = old.sync.state === state && old.sync.pending === pending && old.sync.message === status.message;
    snapshot = {
      ready: stored !== undefined,
      patterns: shown.patterns === view.patterns ? old.patterns : [...view.patterns.values()],
      projects: shown.projects === view.projects ? old.projects : [...view.projects.values()],
      sync: same ? old.sync : { ...status, state, pending },
    };
    shown = view;
    if (old.ready === snapshot.ready && old.patterns === snapshot.patterns && old.projects === snapshot.projects && old.sync === snapshot.sync)
      snapshot = old;
    else for (const listener of listeners) listener();
  }

  // Writing. Changes show at once and are written in order; whatever queues up during a write goes into the next one.

  function commit(run: (state: State) => State): Promise<void> {
    return new Promise((resolve, reject) => {
      const queued: Queued = { change: run, resolve, reject };
      applyQueued(queued, view); // an impossible change is refused right here
      queue.push(queued);
      publish();
      void flush();
    });
  }

  let flushing = false;
  async function flush() {
    if (flushing) return;
    flushing = true;
    while (queue.length) {
      const batch = [...queue];
      try {
        const before = stored?.revision;
        const written = await db.update(stored, (state) =>
          batch.reduce((s, q) => {
            q.error = undefined;
            try {
              return applyQueued(q, s);
            } catch (error) {
              q.error = error; // another tab made it impossible
              return s;
            }
          }, state),
        );
        stored = written;
        if (written.revision !== before) channel.postMessage("changed");
      } catch (error) {
        for (const q of batch) q.error = error;
      }
      queue = queue.slice(batch.length);
      publish();
      for (const q of batch) q.error === undefined ? q.resolve() : q.reject(q.error);
    }
    flushing = false;
  }

  /** For what the user does: waits for the database at startup, and syncs afterwards. */
  async function act(run: (state: State) => State) {
    if (!stored) await loaded;
    await commit(run);
    if (view.outbox.size) schedule(delay);
  }

  /** Merging keeps the latest time, so each change must be later than the ones it follows, whatever the clocks say. */
  function timeAfter(record?: ProjectRecord): string {
    const seen = record ? [record.settingsAt, ...Object.values(record.progressAt)].map((t) => Date.parse(t) + 1) : [];
    return new Date(Math.max(Date.now(), ...seen)).toISOString();
  }

  /** For what the user does to a project: `run` gets the time to give it. */
  const change = (id: string, run: (state: State, at: string) => State) =>
    act((state) => {
      const fixed = fixTimes(state, Date.now());
      return run(fixed, timeAfter(fixed.projects.get(id)));
    });

  // Syncing

  const sync = createSync({ state: () => view, commit, timeAfter }, fetch);
  let running: Promise<void> | undefined;
  let next: Promise<void> | undefined;
  let retryRefused = true;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timerDue = 0;

  function schedule(wait: number) {
    const due = performance.now() + wait;
    if (closing.signal.aborted || (timer !== undefined && timerDue <= due)) return;
    clearTimeout(timer);
    timerDue = due;
    timer = setTimeout(() => {
      timer = undefined;
      // Becoming visible starts it again.
      if (document.visibilityState === "visible" || view.outbox.size) void startSync();
    }, wait);
  }

  function startSync(): Promise<void> {
    if (running) return (next ??= running.then(() => ((next = undefined), startSync())));
    return (running = runSync().finally(() => (running = undefined)));
  }

  async function runSync() {
    try {
      await loaded;
    } catch (error) {
      console.error(error);
      status = { state: "error", message: "This browser does not let knitlog store anything. Turn off private browsing or free up space, then reload." };
      return publish();
    }
    const run = async () => {
      const retry = retryRefused;
      retryRefused = false;
      if (!closing.signal.aborted) status = await sync.run({ retryRefused: retry });
    };
    // Only one tab syncs at a time. Browsers have locks on https and localhost only.
    await (navigator.locks ? navigator.locks.request(`${name}-sync`, run) : run());
    publish();
    failures = status.state === "offline" ? failures + 1 : 0;
    if (failures) schedule(Math.min(POLL, FIRST_RETRY * 2 ** (failures - 1)));
    else schedule(status.state === "synced" && sync.hasWork() ? delay : POLL);
  }

  const missed = journal.recover();
  const loaded = db.update(undefined, missed.apply).then((result) => {
    stored = result;
    missed.clear();
    publish();
  });
  void startSync();
  channel.onmessage = () => void loaded.then(() => commit((state) => state)).catch(console.error);
  void navigator.storage?.persist?.().catch(() => {}); // unsent changes must survive the browser's clean-up

  const { signal } = closing;
  window.addEventListener("online", () => void startSync(), { signal });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void startSync(), { signal });

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async importPattern(input, { asVersion } = {}) {
      const isObject = typeof input === "object" && input !== null && !Array.isArray(input);
      const candidate: unknown = structuredClone(asVersion !== undefined && isObject ? { ...input, version: asVersion } : input);
      const problems = checkPattern(candidate);
      if (problems.length) return { ok: false, reason: "problems", problems };

      const pattern = candidate as Pattern;
      let result: ImportResult | undefined;
      await act((state) => {
        const existing = state.patterns.get(patternKey(pattern.id, pattern.version))?.pattern;
        const next = nextVersion(state, pattern.id);
        if (existing && samePattern(existing, pattern)) {
          result = { ok: true, pattern: existing, status: "unchanged" };
          return state;
        }
        if (existing) {
          result = { ok: false, reason: "conflict", nextVersion: next };
          return state;
        }
        result = { ok: true, pattern, status: next > 1 ? "new-version" : "added" };
        return addPattern(state, pattern, new Date().toISOString());
      });
      return result!;
    },

    deletePattern: (id) => act((state) => removePattern(state, id)),

    async saveProject(project) {
      const copy = structuredClone(project);
      await change(copy.id, (state, at) => saveProject(state, copy, at));
    },

    async setProgress(projectId, key, progress) {
      const copy = { ...progress };
      if (!stored) await loaded;
      const saving = change(projectId, (state, at) => setProgress(state, projectId, key, copy, at));
      const at = view.projects.get(projectId)?.progressAt[key];
      const saved = at !== undefined ? journal.add({ id: projectId, step: key, progress: copy, at }) : undefined;
      await saving;
      saved?.();
    },

    deleteProject: (id) => act((state) => removeProject(state, id)),

    async syncNow() {
      retryRefused = true;
      status = { state: "syncing" };
      publish();
      await startSync();
    },

    close() {
      closing.abort();
      clearTimeout(timer);
      channel.close();
      db.close();
    },
  };
}

function applyQueued(q: Queued, state: State): State {
  if (q.from !== state || !q.to) {
    q.to = q.change(state);
    q.from = state;
  }
  return q.to;
}
