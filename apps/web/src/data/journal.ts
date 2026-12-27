import type { StepProgress } from "@knitlog/core";
import { setProgress, type State } from "./state.ts";

interface Tap {
  id: string;
  step: string;
  progress: StepProgress;
  at: string;
}

/**
 * Progress on its way to the database. A browser that closes a page drops its unfinished database writes, and with
 * them the last tap. localStorage writes at once, so the next start can still find it here.
 */
export function openJournal(name: string) {
  const prefix = `${name}:tap:`;

  const load = (): [key: string, text: string][] => Object.keys(localStorage).flatMap((key) => (key.startsWith(prefix) ? [[key, localStorage.getItem(key)!]] : []));

  /** Removes a tap, unless a newer one has taken its place. */
  const remove = (key: string, text: string) => {
    if (localStorage.getItem(key) === text) localStorage.removeItem(key);
  };

  return {
    /** Returns what to call once the tap is in the database. */
    add(tap: Tap): () => void {
      const key = `${prefix}${tap.id}/${tap.step}`;
      const text = JSON.stringify(tap);
      try {
        localStorage.setItem(key, text);
      } catch {
        // Full. The database is still being written.
      }
      return () => remove(key, text);
    },

    /** The taps the database missed. */
    recover(): { apply(state: State): State; clear(): void } {
      const found = load();
      return {
        apply: (state) =>
          found.reduce((s, [, text]) => {
            const { id, step, progress, at } = JSON.parse(text) as Tap;
            const record = s.projects.get(id);
            const stored = record?.progressAt[step];
            return record && (stored === undefined || stored < at) ? setProgress(s, id, step, progress, at) : s;
          }, state),
        clear: () => found.forEach(([key, text]) => remove(key, text)),
      };
    },
  };
}
