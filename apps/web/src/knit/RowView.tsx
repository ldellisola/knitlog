import type { PatternRow, ResolvedPattern, ResolvedStep, RowGuide } from "@knitlog/core";
import { capital, count, rowWord } from "../screens/words.ts";
import { writtenRow, type Side } from "./chart.ts";
import { ChartView } from "./ChartView.tsx";
import { signedStitches } from "./steps.ts";

const shapingCount = ({ time, of, change }: RowGuide["shaping"][number]) => `${time} of ${of}${change ? `, ${signedStitches(change)}` : ""}`;

export function Shaping({ guide, next, step }: { guide: RowGuide; next?: RowGuide; step: ResolvedStep }) {
  return (
    <>
      {guide.shaping.map((s, i) => (
        <div className="kn-shaping" key={i}>
          <p className="kn-shaping-text">{s.text}</p>
          <p className="kn-shaping-count">
            {shapingCount(s)}
          </p>
        </div>
      ))}
      {next?.shaping.map((s, i) => (
        <p className="kn-shaping-next" key={i}>
          <strong>On the next {rowWord(step)}:</strong> {s.text} <span>{shapingCount(s)}</span>
        </p>
      ))}
    </>
  );
}

/** Side and reading direction. Without a chart there is nothing to read in a direction. */
export function Direction({ side, step, hasChart }: { side: Side; step: ResolvedStep; hasChart: boolean }) {
  if (step.worked === "round" && !hasChart) return null;
  const toLeft = side === "right-side";
  return (
    <p className="kn-direction">
      {step.worked === "round" ? "In the round" : toLeft ? "Right side" : "Wrong side"}
      {hasChart && (
        <span>
          <svg viewBox="0 0 32 14" aria-hidden="true">
            <path d={toLeft ? "M31 7H2M8 1L2 7l6 6" : "M1 7H30M24 1l6 6l-6 6"} />
          </svg>
          {toLeft ? "right to left" : "left to right"}
        </span>
      )}
    </p>
  );
}

interface Props {
  pattern: ResolvedPattern;
  step: ResolvedStep;
  rows: PatternRow[];
  showWritten: boolean;
}

/** The chart or written row to follow now, for each pattern across the row. */
export function PatternRows({ pattern, step, rows, showWritten }: Props) {
  // Panels are listed as met on a right-side row; on the way back they come in the opposite order.
  const placed = rows.map((row, i) => ({ row, id: i }));
  if (rows[0]?.side === "wrong-side") placed.reverse();
  const many = rows.length > 1;

  const items = placed.map(({ row, id }) => {
    const chart = pattern.charts.find((c) => c.id === row.chart);
    const written = pattern.stitchPatterns.find((p) => p.id === row.stitchPattern);
    const work = step.work.find((w) => w.chart === row.chart);
    const words = chart ? writtenRow(pattern, chart, row.row, row.side, row.stitches) : written!.rows[row.row - 1]!;
    const heading = (
      <h3>
        {capital(chart?.name ?? chart?.id ?? written!.name)}
        {row.stitches !== undefined && <span>{count(row.stitches, "st")}</span>}
        {row.of > 1 && (
          <span>
            {chart ? "chart row" : "row"} {row.row} of {row.of}
          </span>
        )}
      </h3>
    );
    const uncounted = row.uncounted && (
      <p className="kn-quiet">Carry on from your last {rowWord(step)} of this pattern. Those {rowWord(step)}s were not counted, so here it starts at row 1.</p>
    );
    return (
      <li key={id} className="kn-panel">
        {chart ? (
          <ChartView pattern={pattern} chart={chart} currentRow={row.row} currentSide={row.side} flat={step.worked === "flat"} stitches={row.stitches} heading={heading}>
            {/* Without the words on screen, the chart still reads them to screen readers. */}
            {showWritten && <p className="kn-written">{words}</p>}
            {work?.fit === "anchored" && (
              <p className="kn-quiet">
                {work.anchor ? `Line up “${work.anchor}” in the chart with that point in the knitting.` : "Centre the chart on the knitting."} It may start and end inside a repeat.
              </p>
            )}
            {uncounted}
          </ChartView>
        ) : (
          <>
            {heading}
            <p className="kn-written">{words}</p>
            {uncounted}
          </>
        )}
      </li>
    );
  });
  return many ? <ol className="kn-panels kn-panels-many" aria-label="In the order you knit them">{items}</ol> : <ul className="kn-panels">{items}</ul>;
}
