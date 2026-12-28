import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Chart } from "@knitlog/core";
import { copiesToDraw, inkOn, isColourwork, isFlat, rowStitches, symbolsIn, writtenRow, type AnyPattern, type ChartStitch, type Side } from "./chart.ts";
import { CELL, StitchSymbol } from "./StitchSymbol.tsx";
import "./chart.css";

const GUTTER = 30;
const STRIP = 20;
const ZOOMS = [0.6, 0.8, 1, 1.35, 1.8, 2.4];

interface Props {
  pattern: AnyPattern;
  chart: Chart;
  /** Row being knitted, from 1. Lower rows are dimmed. */
  currentRow?: number;
  /** Side facing on the current row. */
  currentSide?: Side;
  /** Whether the current step is knitted flat. Judged by the whole pattern when left out. */
  flat?: boolean;
  /** Stitches the chart is worked over, on the current row or else the first. Leave out when not known. */
  stitches?: number;
  /** Shown instead of the name. */
  heading?: ReactNode;
  /** Shown below the chart, above the key. */
  children?: ReactNode;
}

export function ChartView({ pattern, chart, currentRow, currentSide, flat: stepIsFlat, stitches: across, heading, children }: Props) {
  const [zoom, setZoom] = useState(2);
  const scroller = useRef<HTMLDivElement>(null);
  const height = chart.rows.length;
  const ownColumns = [...chart.rows[0]!].length;
  const [from, to] = chart.repeat ?? [1, ownColumns];
  const copies = copiesToDraw(pattern, chart, currentRow, across);
  const shift = to - from + 1;
  const columns = ownColumns + (copies - 1) * shift;
  // The copy that carries the marks: the middle one of three, or the right one of two.
  const marked = Math.floor(copies / 2) * shift;
  const name = chart.name ?? chart.id;

  const flat = useMemo(() => stepIsFlat ?? isFlat(pattern, chart), [pattern, chart, stepIsFlat]);
  const rows = useMemo(
    () =>
      chart.rows.map((_, i) =>
        rowStitches(pattern, chart, height - i).flatMap((s) => {
          if (s.column < from) return [s];
          if (s.column > to) return [{ ...s, column: s.column + (copies - 1) * shift }];
          return Array.from({ length: copies }, (_, copy) => ({ ...s, column: s.column + copy * shift }));
        }),
      ),
    [pattern, chart, height, from, to, copies, shift],
  );
  const fillOf = (yarn: string) => pattern.yarns.find((y) => y.id === yarn)!.colour.hex;

  const sideOf = (row: number): Side => {
    if (!flat) return "right-side";
    const known = currentRow !== undefined && currentSide ? { row: currentRow, side: currentSide } : { row: 1, side: chart.firstRow ?? "right-side" };
    const same = (row - known.row) % 2 === 0;
    return same === (known.side === "right-side") ? "right-side" : "wrong-side";
  };
  const side = currentRow === undefined ? undefined : sideOf(currentRow);

  const left = flat && height > 1 ? GUTTER : side === "wrong-side" ? GUTTER : 4;
  const width = left + columns * CELL + GUTTER;
  const anchors = new Map<number, string>();
  for (const [anchor, own] of Object.entries(chart.anchors ?? {})) {
    const column = own + (own < from ? 0 : own > to ? (copies - 1) * shift : marked);
    anchors.set(column, anchors.has(column) ? `${anchors.get(column)}, ${anchor}` : anchor);
  }
  const showRepeat = chart.repeat !== undefined || copies > 1;
  const chartBottom = height * CELL + 3;
  const total = chartBottom + (showRepeat ? STRIP : 0) + (anchors.size ? STRIP : 0) + 2;
  const repeatTop = shift < ownColumns ? 2 : chartBottom + 1;
  const units = width / CELL;

  // Keep the current row in view, at the end where it starts.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || currentRow === undefined) return;
    const middle = ((height - currentRow + 0.5) * CELL) / total;
    box.scrollTop = middle * box.scrollHeight - box.clientHeight / 2;
    box.scrollLeft = side === "wrong-side" ? 0 : box.scrollWidth;
  }, [currentRow, side, zoom, height, total]);

  const x = (column: number) => left + (column - 1) * CELL;
  const label =
    `${name} chart, ${ownColumns} columns, ${height} ${height === 1 ? "row" : "rows"}${copies > 1 ? `, repeat drawn ${copies} times` : ""}.` +
    (currentRow !== undefined ? ` Row ${currentRow}: ${writtenRow(pattern, chart, currentRow, side!)}` : "");

  return (
    <figure className="kn-chart">
      <figcaption className="kn-chart-head">
        {heading ?? <span className="kn-chart-name">{name}</span>}
        <span className="kn-chart-zoom">
          <button type="button" aria-label={`Make ${name} chart smaller`} disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10H16" /></svg>
          </button>
          <button type="button" aria-label={`Make ${name} chart larger`} disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10H16M10 4V16" /></svg>
          </button>
        </span>
      </figcaption>
      {chart.notes && <p className="kn-chart-notes">{chart.notes}</p>}

      <div className={currentRow === undefined ? "kn-chart-scroll" : "kn-chart-scroll kn-chart-follow"} ref={scroller} tabIndex={0} role="group" aria-label={`${name} chart, scrollable`}>
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${width} ${total}`}
          style={{ width: `calc(clamp(${units * 16}px, 100%, ${units * 30}px) * ${ZOOMS[zoom]})` }}
        >
          {rows.map((stitches, i) => {
            const row = height - i;
            const current = row === currentRow;
            const onLeft = sideOf(row) === "wrong-side";
            return (
              <g key={row}>
                {stitches.map((s) => (
                  <Cell key={s.column} stitch={s} fill={fillOf(s.yarn)} x={x(s.column)} y={i * CELL + 2} />
                ))}
                {currentRow !== undefined && row < currentRow && (
                  <rect className="kn-chart-worked" x={x(1)} y={i * CELL + 2} width={columns * CELL} height={CELL} />
                )}
                <text
                  className={current ? "kn-chart-row kn-chart-row-now" : "kn-chart-row"}
                  x={onLeft ? left - (current ? 14 : 5) : x(columns + 1) + (current ? 14 : 5)}
                  y={i * CELL + 16}
                  textAnchor={onLeft ? "end" : "start"}
                >
                  {row}
                </text>
              </g>
            );
          })}

          {showRepeat && (
            <g className="kn-chart-repeat">
              {/* Lines through the chart only where they set off edge stitches: otherwise they would cut the motif. */}
              <path d={`M${x(from + marked)} ${repeatTop}V${chartBottom + 6}H${x(to + 1 + marked)}V${repeatTop}`} />
              <text x={(x(from + marked) + x(to + 1 + marked)) / 2} y={chartBottom + 17} textAnchor="middle">
                Repeat
              </text>
            </g>
          )}
          {[...anchors].map(([column, anchor]) => {
            const middle = x(column) + CELL / 2;
            const top = total - STRIP;
            // Near an edge the label grows inwards, so it is not cut off.
            const align = column <= 2 ? "start" : column > columns - 2 ? "end" : "middle";
            return (
              <g className="kn-chart-anchor" key={anchor}>
                <path d={`M${middle} ${top}l4 6h-8z`} />
                <text x={align === "start" ? middle - 4 : align === "end" ? middle + 4 : middle} y={top + 15} textAnchor={align}>
                  {anchor}
                </text>
              </g>
            );
          })}

          {currentRow !== undefined && currentRow >= 1 && currentRow <= height && (
            <g className="kn-chart-now">
              <rect className="kn-chart-now-halo" x={x(1)} y={(height - currentRow) * CELL + 2} width={columns * CELL} height={CELL} />
              <rect x={x(1)} y={(height - currentRow) * CELL + 2} width={columns * CELL} height={CELL} />
              <path
                transform={`translate(0 ${(height - currentRow) * CELL + 12})`}
                d={side === "wrong-side" ? `M${left - 10} -4l6 4l-6 4z` : `M${x(columns + 1) + 11} -4l-6 4l6 4z`}
              />
            </g>
          )}
        </svg>
      </div>
      {children}
      {/* While knitting, the key is one tap away instead of pushing the next panel down. */}
      <details className="kn-key" open={currentRow === undefined}>
        <summary>Key</summary>
        <Key pattern={pattern} chart={chart} fillOf={fillOf} flat={flat} />
      </details>
    </figure>
  );
}

function Cell({ stitch, fill, x, y }: { stitch: ChartStitch; fill: string; x: number; y: number }) {
  const none = stitch.id === "none";
  return (
    <g transform={`translate(${x} ${y})`} style={{ color: inkOn(fill) }}>
      <rect className={none ? "kn-cell-none" : "kn-cell"} width={stitch.width * CELL} height={CELL} fill={none ? undefined : fill} />
      <StitchSymbol of={stitch} fill={fill} />
    </g>
  );
}

export function StitchSwatch({ stitch, fill }: { stitch: ChartStitch; fill: string }) {
  return (
    <svg className="kn-swatch" viewBox={`-1 -1 ${stitch.width * CELL + 2} ${CELL + 2}`} style={{ aspectRatio: `${stitch.width * CELL + 2} / ${CELL + 2}` }} aria-hidden="true">
      <Cell stitch={stitch} fill={fill} x={0} y={0} />
    </svg>
  );
}

export function StitchHelp({ stitch: { stitch }, flat }: { stitch: ChartStitch; flat: boolean }) {
  return (
    <>
      {stitch.instructions}
      {flat && stitch.wrongSide && <> <strong>Wrong side:</strong> {stitch.wrongSide}</>}
    </>
  );
}

function Key({ pattern, chart, fillOf, flat }: { pattern: AnyPattern; chart: Chart; fillOf: (yarn: string) => string; flat: boolean }) {
  const [open, setOpen] = useState<number>();
  const helpId = useId();
  const symbols = symbolsIn(pattern, chart);
  const colour = isColourwork(pattern, chart);
  const yarnName = (id: string) => pattern.yarns.find((y) => y.id === id)!.colour.name;
  const nameOf = (s: ChartStitch) => {
    if (s.id === "none" || !colour) return s.stitch.name;
    return s.named ? `${s.stitch.name}, ${yarnName(s.yarn)}` : yarnName(s.yarn);
  };
  const shown = open === undefined ? undefined : symbols[open];

  return (
    <>
      <ul aria-label={`Symbols in the ${chart.name ?? chart.id} chart`}>
        {symbols.map((s, i) => (
          <li key={i}>
            <button type="button" aria-expanded={open === i} aria-controls={helpId} onClick={() => setOpen(open === i ? undefined : i)}>
              <StitchSwatch stitch={s} fill={fillOf(s.yarn)} />
              {nameOf(s)}
            </button>
          </li>
        ))}
      </ul>
      <p id={helpId} className="kn-key-help" aria-live="polite" hidden={!shown}>
        {shown && <><strong>{shown.stitch.name} ({shown.stitch.abbr}).</strong> <StitchHelp stitch={shown} flat={flat} /></>}
      </p>
    </>
  );
}
