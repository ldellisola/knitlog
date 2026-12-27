// The file format, matching schema/v0.1. Keep the two in step.

/** One value for all sizes, or one per size. null = does not apply to that size. */
export type PerSize<T> = T | (T | null)[];
export type Values = Record<string, PerSize<number | string>>;

export interface Stitch {
  name: string;
  abbr: string;
  uses: number;
  makes: number;
  width?: number;
  instructions: string;
  wrongSide?: string;
}

export interface Chart {
  id: string;
  name?: string;
  notes?: string;
  legend: Record<string, { stitch?: string; yarn?: string }>;
  /** Top row first; row 1 is the last string. */
  rows: string[];
  firstRow?: "right-side" | "wrong-side";
  repeat?: [number, number];
  anchors?: Record<string, number>;
}

export interface StitchPattern {
  id: string;
  name: string;
  multiple?: number;
  plus?: number;
  rows: string[];
  values?: Values;
}

export interface Panel {
  chart?: string;
  stitchPattern?: string;
  /** When the step starts. */
  stitches: PerSize<number>;
}

export interface Work {
  chart?: string;
  stitchPattern?: string;
  panels?: Panel[];
  times?: PerSize<number>;
  loop?: boolean;
  /** Start after the row where the same pattern stopped earlier in this part. */
  continues?: boolean;
  fit?: "repeat" | "anchored";
  anchor?: string;
  sizes?: string[];
}

export interface Shaping {
  text: string;
  values?: Values;
  start: number;
  every?: number;
  times?: PerSize<number>;
  change?: PerSize<number>;
  changes?: number[];
}

export interface Step {
  id: string;
  text: string;
  values?: Values;
  tip?: string;
  sizes?: string[];
  worked?: "round" | "flat";
  firstRow?: "right-side" | "wrong-side";
  work?: Work[];
  rows?: PerSize<number>;
  length?: { cm: PerSize<number>; from: "step" | "part" };
  repeat?: { times: PerSize<number>; change?: PerSize<number> };
  shaping?: Shaping[];
  change?: PerSize<number>;
  resetsCount?: boolean;
  stitchCount?: PerSize<number>;
}

export interface Part {
  id: string;
  name: string;
  notes?: string;
  make?: number;
  worked: "round" | "flat";
  startsFrom?: string[];
  steps: Step[];
}

export interface Yarn {
  id: string;
  weight: string;
  colour: { name: string; hex: string };
  metres?: PerSize<number>;
}

export interface Pattern {
  schemaVersion: "0.1";
  id: string;
  version: number;
  name: string;
  designer?: string;
  description?: string;
  kind: string;
  source?: { title?: string; url?: string; originalLanguage?: string; notes?: string };
  sizes: string[];
  measurements?: { name: string; cm: PerSize<number> }[];
  gauge?: { stitches: number; rows?: number; overCm: number; needle?: string; in?: string };
  needles: { id: string; mm: number; use?: string }[];
  yarns: Yarn[];
  background?: string;
  notions?: string[];
  stitches?: Record<string, Stitch>;
  stitchPatterns?: StitchPattern[];
  charts?: Chart[];
  notes?: string;
  parts: Part[];
}

export interface Override {
  part: string;
  step: string;
  field: string;
  value: number | string;
  reason?: string;
}

export interface StepProgress {
  done?: boolean;
  row?: number;
  count?: number;
}

export interface Project {
  schemaVersion: "0.1";
  id: string;
  patternId: string;
  patternVersion: number;
  name?: string;
  size: string;
  status: "planned" | "active" | "paused" | "finished" | "abandoned";
  startedOn?: string;
  finishedOn?: string;
  yarns?: {
    for: string;
    brand?: string;
    name?: string;
    shade?: string;
    hex?: string;
    fibre?: string;
    metresPerBall?: number;
    gramsPerBall?: number;
    balls?: number;
    dyeLot?: string;
  }[];
  needles?: { for: string; mm: number; notes?: string }[];
  overrides?: Override[];
  notes?: { text: string; on?: string; part?: string; step?: string }[];
  progress?: Record<string, StepProgress>;
}
