import { checkPattern, mergeProgress, mergeSettings, type Pattern, type Project } from "@knitlog/core";
import type { DataStore, Snapshot, SyncStatus } from "../src/data/types.ts";

/** Keeps everything in memory, to test and look at screens without the real store. */
export function fakeStore(patterns: Pattern[] = [], projects: Project[] = [], sync: SyncStatus = { state: "synced", pending: 0 }): DataStore {
  const at = () => new Date().toISOString();
  let snapshot: Snapshot = {
    ready: true,
    patterns: patterns.map((pattern) => ({ pattern, importedAt: at() })),
    projects: projects.map((project) => mergeSettings(undefined, { project, at: "2020-01-01T00:00:00.000Z" })),
    sync,
  };
  const listeners = new Set<() => void>();
  const update = (change: Partial<Snapshot>) => {
    snapshot = { ...snapshot, ...change };
    listeners.forEach((l) => l());
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    async importPattern(input, { asVersion } = {}) {
      const pattern = (asVersion ? { ...(input as Pattern), version: asVersion } : input) as Pattern;
      const problems = checkPattern(pattern);
      if (problems.length) return { ok: false, reason: "problems", problems };
      const versions = snapshot.patterns.map((s) => s.pattern).filter((p) => p.id === pattern.id);
      if (versions.some((p) => p.version === pattern.version)) return { ok: false, reason: "conflict", nextVersion: Math.max(...versions.map((p) => p.version)) + 1 };
      update({ patterns: [...snapshot.patterns, { pattern, importedAt: at() }] });
      return { ok: true, pattern, status: versions.length ? "new-version" : "added" };
    },
    async deletePattern(id) {
      update({ patterns: snapshot.patterns.filter((s) => s.pattern.id !== id) });
    },
    async saveProject(project) {
      const old = snapshot.projects.find((r) => r.project.id === project.id);
      const merged = mergeSettings(old, { project, at: at() });
      update({ projects: old ? snapshot.projects.map((r) => (r === old ? merged : r)) : [...snapshot.projects, merged] });
    },
    async setProgress(id, key, progress) {
      update({ projects: snapshot.projects.map((r) => (r.project.id === id ? mergeProgress(r, { [key]: { ...progress, at: at() } }) : r)) });
    },
    async deleteProject(id) {
      update({ projects: snapshot.projects.filter((r) => r.project.id !== id) });
    },
    async syncNow() {},
  };
}
