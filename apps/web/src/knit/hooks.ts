import { useEffect, useRef, useState } from "react";
import type { StepProgress } from "@knitlog/core";
import { useStore } from "../data/context.tsx";
import type { Progress } from "./steps.ts";

/** Progress that reacts at once, so that quick taps are all counted while the device is still saving. */
export function useProgress(projectId: string, saved: Progress = {}) {
  const store = useStore();
  const [failed, setFailed] = useState(false);
  const [, redraw] = useState(0);
  const unsaved = useRef<Progress>({});

  const read = (key: string): StepProgress => unsaved.current[key] ?? saved[key] ?? {};
  const update = (key: string, change: StepProgress) => {
    const next = { ...read(key), ...change };
    unsaved.current = { ...unsaved.current, [key]: next };
    setFailed(false);
    redraw((n) => n + 1);
    store
      .setProgress(projectId, key, next)
      .catch(() => setFailed(true))
      .finally(() => {
        if (unsaved.current[key] !== next) return;
        const { [key]: _, ...rest } = unsaved.current;
        unsaved.current = rest;
        redraw((n) => n + 1);
      });
  };
  return { progress: { ...saved, ...unsaved.current }, read, update, failed };
}

const saved = (name: string) => localStorage.getItem(`knitlog:${name}`);

/** A text remembered on this device; null when there is none. */
export function useSaved(name: string) {
  const [text, setText] = useState(() => saved(name));
  const set = (value: string | null) => {
    if (value) localStorage.setItem(`knitlog:${name}`, value);
    else localStorage.removeItem(`knitlog:${name}`);
    setText(value);
  };
  return [text, set] as const;
}

/** An on/off choice remembered on this device. */
export function usePreference(name: string, initial: boolean) {
  const [text, set] = useSaved(name);
  return [text === null ? initial : text === "true", (value: boolean) => set(String(value))] as const;
}

/** The step chosen to be knitted out of order, by its key. */
export const useChosenStep = (projectId: string) => useSaved(`now:${projectId}`);
export const chosenStep = (projectId: string): string | null => saved(`now:${projectId}`);

/** Keeps the screen awake. The browser drops the lock when the page is hidden, so it is asked for again. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let stopped = false;
    let lock: WakeLockSentinel | undefined;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (stopped) void got.release();
        else lock = got;
      } catch {
        // Refused, for example on low battery. Knitting goes on without it.
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, [on]);
}
