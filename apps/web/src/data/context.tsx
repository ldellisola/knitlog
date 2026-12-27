import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import type { Pattern } from "@knitlog/core";
import type { DataStore, Snapshot } from "./types.ts";

const StoreContext = createContext<DataStore | null>(null);

export function StoreProvider({ store, children }: { store: DataStore; children: ReactNode }) {
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useStore(): DataStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreProvider is missing");
  return store;
}

export function useSnapshot(): Snapshot {
  const store = useStore();
  return useSyncExternalStore((l) => store.subscribe(l), () => store.getSnapshot());
}

/** A given version of a pattern, or the newest one. */
export function findPattern(snapshot: Snapshot, id: string, version?: number): Pattern | undefined {
  return snapshot.patterns
    .map((s) => s.pattern)
    .filter((p) => p.id === id && (version === undefined || p.version === version))
    .sort((a, b) => b.version - a.version)[0];
}
