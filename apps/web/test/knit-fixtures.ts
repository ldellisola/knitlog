import type { Pattern, Project } from "@knitlog/core";
import type { DataStore, Snapshot } from "../src/data/types.ts";
import fjord from "../../../examples/fjord-scarf.pattern.json" with { type: "json" };
import fjordProject from "../../../examples/fjord-scarf.project.json" with { type: "json" };

export const scarf = fjord as unknown as Pattern;
export const scarfProject = fjordProject as unknown as Project;

/** An invented yoke sweater: sleeves made twice, colour charts and raglan shaping in the same rounds. */
export const yoke: Pattern = {
  schemaVersion: "0.1",
  id: "tern-yoke",
  version: 1,
  name: "Tern yoke",
  kind: "sweater",
  sizes: ["S", "M"],
  needles: [{ id: "main", mm: 4 }],
  yarns: [
    { id: "navy", weight: "worsted", colour: { name: "Navy", hex: "#223355" } },
    { id: "cream", weight: "worsted", colour: { name: "Cream", hex: "#EEE6D5" } },
    { id: "rust", weight: "worsted", colour: { name: "Rust", hex: "#B5533A" } },
  ],
  charts: [
    {
      id: "terns",
      name: "Terns",
      legend: { ".": {}, x: { yarn: "cream" }, o: { yarn: "rust" } },
      rows: [
        "............",
        "x..x..x..x..",
        "xx.xx.xx.xx.",
        "............",
        "..x.....x...",
        ".xxx...xxx..",
        "xxoxx.xxoxx.",
        ".x.x...x.x..",
        "x...x.x...x.",
        "............",
        ".o..o..o..o.",
        "ooooooooo.o.",
        "o..o..o..o..",
        "............",
      ],
      repeat: [1, 12],
      anchors: { centre: 3 },
    },
  ],
  parts: [
    {
      id: "sleeve",
      name: "Sleeve",
      make: 2,
      worked: "round",
      steps: [
        { id: "cast-on", text: "Cast on {n} sts and join.", values: { n: [40, 44] }, stitchCount: [40, 44] },
        {
          id: "increase",
          text: "Knit in the round, and increase 1 st on each side of the marker every 3 cm.",
          repeat: { times: [6, 8], change: 2 },
          stitchCount: [52, 60],
        },
        { id: "even", text: "Knit even until the sleeve is long enough.", length: { cm: [44, 46], from: "part" } },
      ],
    },
    {
      id: "yoke",
      name: "Yoke",
      worked: "round",
      steps: [
        { id: "join", text: "Join body and sleeves, with a marker at each of the 4 lines.", resetsCount: true, stitchCount: [240, 264] },
        {
          id: "raglan",
          text: "Work the chart, and decrease along the raglan lines at the same time.",
          tip: "Keep the chart lined up with the centre of the front.",
          rows: 40,
          work: [{ chart: "terns", fit: "anchored", anchor: "centre", loop: true }],
          repeat: { times: 3 },
          shaping: [{ text: "Decrease at each marker", start: 2, every: 2, times: 20, change: -8 }],
          stitchCount: [80, 104],
        },
        { id: "bind-off", text: "Bind off.", change: [-80, -104], stitchCount: 0 },
      ],
    },
  ],
};

export const yokeProject: Project = {
  schemaVersion: "0.1",
  id: "my-yoke",
  patternId: "tern-yoke",
  patternVersion: 1,
  size: "S",
  status: "active",
  yarns: [{ for: "cream", hex: "#F3E3B8", shade: "04 Buttermilk" }],
};

/** Everything before the yoke chart. */
export const untilRaglan = Object.fromEntries(
  ["sleeve#1/cast-on", "sleeve#1/increase", "sleeve#1/even", "sleeve#2/cast-on", "sleeve#2/increase", "sleeve#2/even", "yoke#1/join"].map((k) => [k, { done: true }]),
);

/** A data store in memory. Saving takes a moment, as it does on a device. */
export function fakeStore(patterns: Pattern[], projects: Project[], overrides: Partial<Snapshot> = {}) {
  let snapshot: Snapshot = {
    ready: true,
    patterns: patterns.map((pattern) => ({ pattern, importedAt: "2026-01-01T00:00:00.000Z" })),
    projects: projects.map((project) => ({ project, settingsAt: "2026-01-01T00:00:00.000Z", progressAt: {} })),
    sync: { state: "synced", pending: 0 },
    ...overrides,
  };
  const listeners = new Set<() => void>();
  const change = async (id: string, edit: (p: Project) => Project) => {
    await new Promise((r) => setTimeout(r, 5));
    snapshot = { ...snapshot, projects: snapshot.projects.map((r) => (r.project.id === id ? { ...r, project: edit(r.project) } : r)) };
    for (const l of listeners) l();
  };
  const unused = () => Promise.reject(new Error("not used here"));
  const store: DataStore = {
    getSnapshot: () => snapshot,
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    saveProject: (project) => change(project.id, (old) => ({ ...project, progress: old.progress })),
    setProgress: (id, key, progress) => change(id, (p) => ({ ...p, progress: { ...p.progress, [key]: progress } })),
    importPattern: unused,
    deletePattern: unused,
    deleteProject: unused,
    syncNow: async () => {},
  };
  return { store, project: () => snapshot.projects[0]!.project };
}
