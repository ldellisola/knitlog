import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from "idb";
import type { ProjectRecord, StoredPattern } from "@knitlog/core";
import type { Entry, State } from "./state.ts";

interface Schema extends DBSchema {
  patterns: { key: string; value: StoredPattern };
  projects: { key: string; value: ProjectRecord };
  outbox: { key: string; value: Entry };
  /** "revision" goes up with every write, so a tab can tell whether its copy is current. "database" is State.database. */
  meta: { key: string; value: number | string };
}

const TABLES = ["patterns", "projects", "outbox"] as const;
const STORES = [...TABLES, "meta"] as const;

export interface Loaded {
  state: State;
  revision: number;
}

export function openDatabase(name: string) {
  let opened: Promise<IDBPDatabase<Schema>> | undefined;
  const reset = () => (opened = undefined);
  const open = () =>
    (opened ??= openDB<Schema>(name, 1, {
      upgrade: (db) => STORES.forEach((store) => db.createObjectStore(store)),
      terminated: reset,
    }).catch((error: unknown) => {
      reset();
      throw error;
    }));

  async function begin() {
    try {
      return (await open()).transaction(STORES, "readwrite");
    } catch {
      // Phones close the database of an app in the background, sometimes without telling it.
      reset();
      return (await open()).transaction(STORES, "readwrite");
    }
  }

  return {
    /** Stores what change() makes of the current content, in one transaction. */
    async update(cached: Loaded | undefined, change: (state: State) => State): Promise<Loaded> {
      const tx = await begin();
      tx.done.catch(() => {}); // failures are reported below
      try {
        const current = await read(tx, cached);
        const state = change(current.state);
        if (state === current.state) {
          await tx.done;
          return current;
        }
        const revision = current.revision + 1;
        const meta = tx.objectStore("meta");
        const writes: Promise<unknown>[] = [meta.put(revision, "revision")];
        if (state.database !== undefined) writes.push(meta.put(state.database, "database"));
        for (const table of TABLES) {
          const before: Map<string, unknown> = current.state[table];
          for (const key of before.keys()) if (!state[table].has(key)) writes.push(tx.objectStore(table).delete(key));
          for (const [key, value] of state[table]) if (before.get(key) !== value) writes.push(tx.objectStore(table).put(value, key));
        }
        await Promise.all([...writes, tx.done]);
        return { state, revision };
      } catch (error) {
        try {
          tx.abort();
        } catch {
          // It had already ended.
        }
        throw error;
      }
    },
    close: () => void opened?.then((db) => db.close()),
  };
}

type Transaction = IDBPTransaction<Schema, typeof STORES, "readwrite">;

async function read(tx: Transaction, cached: Loaded | undefined): Promise<Loaded> {
  const meta = tx.objectStore("meta");
  const revision = ((await meta.get("revision")) as number | undefined) ?? 0;
  if (cached?.revision === revision) return cached;
  const [patterns, projects, outbox, database] = await Promise.all([
    readMap(tx, "patterns"),
    readMap(tx, "projects"),
    readMap(tx, "outbox"),
    meta.get("database") as Promise<string | undefined>,
  ]);
  return { state: { patterns, projects, outbox, database }, revision };
}

async function readMap<T extends (typeof TABLES)[number]>(tx: Transaction, table: T): Promise<Map<string, Schema[T]["value"]>> {
  const store = tx.objectStore(table);
  const [keys, values] = await Promise.all([store.getAllKeys(), store.getAll()]);
  return new Map(keys.map((key, i) => [key, values[i]!]));
}
