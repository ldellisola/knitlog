import type { Pattern, Problem, Project, ProjectRecord, StepProgress, StoredPattern } from "@knitlog/core";

export interface SyncStatus {
  state: "synced" | "syncing" | "offline" | "error";
  /** Local changes the server does not have yet. */
  pending: number;
  /** For "error": what went wrong, in words the user can act on. */
  message?: string;
}

export interface Snapshot {
  /** False until the local database has been read. */
  ready: boolean;
  patterns: StoredPattern[];
  projects: ProjectRecord[];
  sync: SyncStatus;
}

export type ImportResult =
  | { ok: true; pattern: Pattern; status: "added" | "new-version" | "unchanged" }
  | { ok: false; reason: "problems"; problems: Problem[] }
  /** This id and version is already here with other content. Import again with asVersion to keep both. */
  | { ok: false; reason: "conflict"; nextVersion: number };

/**
 * The only way screens touch data. Every method resolves once the change is stored on
 * this device; syncing happens in the background and shows up in Snapshot.sync.
 */
export interface DataStore {
  getSnapshot(): Snapshot;
  subscribe(listener: () => void): () => void;
  importPattern(input: unknown, options?: { asVersion?: number }): Promise<ImportResult>;
  /** Rejects if a project uses the pattern. */
  deletePattern(id: string): Promise<void>;
  /** Creates or updates a project. For an existing one, project.progress is ignored: use setProgress. */
  saveProject(project: Project): Promise<void>;
  /** Replaces the progress of one step, e.g. { row: 12 } or { done: true, row: 36 }. */
  setProgress(projectId: string, key: string, progress: StepProgress): Promise<void>;
  deleteProject(id: string): Promise<void>;
  syncNow(): Promise<void>;
}
