import { stitchLibrary } from "./schema.ts";
import type { Chart, Pattern, Stitch } from "./types.ts";

export type Library = Record<string, Stitch>;
export const libraryFor = (pattern: Pick<Pattern, "stitches">): Library => ({ ...stitchLibrary, ...pattern.stitches });

export interface ChartRow {
  uses: number;
  makes: number;
  /** The same, for the cells inside the repeat only. */
  repeatUses: number;
  repeatMakes: number;
  error?: string;
}

/** Counts the stitches of every row, row 1 first. */
export function measureChart(chart: Chart, library: Library): ChartRow[] {
  const [from, to] = chart.repeat ?? [1, chart.rows[0]!.length];
  return chart.rows.toReversed().map((text) => {
    const cells = [...text];
    const row: ChartRow = { uses: 0, makes: 0, repeatUses: 0, repeatMakes: 0 };
    for (let i = 0; i < cells.length; ) {
      const symbol = cells[i]!;
      const entry = chart.legend[symbol];
      const stitch = entry && library[entry.stitch ?? "k"];
      if (!stitch) return { ...row, error: entry ? `unknown stitch "${entry.stitch}"` : `"${symbol}" is not in the legend` };
      const width = stitch.width ?? 1;
      if (cells.slice(i, i + width).filter((c) => c === symbol).length !== width)
        return { ...row, error: `"${symbol}" (${stitch.name}) must fill ${width} cells` };
      row.uses += stitch.uses;
      row.makes += stitch.makes;
      if (i + 1 >= from && i + 1 <= to) {
        row.repeatUses += stitch.uses;
        row.repeatMakes += stitch.makes;
      }
      i += width;
    }
    return row;
  });
}
