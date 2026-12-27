import type { ReactNode } from "react";
import type { ChartStitch } from "./chart.ts";

/** Size of a chart cell in SVG units. */
export const CELL = 20;

// Each drawn in a 20 x 20 cell with the ink colour as stroke.
const dash = <path d="M5 10H15" />;
const lowDash = <path d="M7 17H13" />;
const loop = <path d="M5 16C9 13 14 9 13 6A3 3 0 0 0 7 6C6 9 11 13 15 16" />;
const right = <path d="M5 15L15 5" />;
const left = <path d="M5 5L15 15" />;

const SYMBOLS: Record<string, ReactNode> = {
  k: <path d="M10 5V15" />,
  p: dash,
  "k-tbl": loop,
  "p-tbl": <g>{loop}{lowDash}</g>,
  sl: <path d="M5 5L10 15L15 5" />,
  yo: <circle cx="10" cy="10" r="5.2" />,
  k2tog: right,
  ssk: left,
  p2tog: <g>{right}{lowDash}</g>,
  k3tog: <path d="M4 16L16 4M10 10V16" />,
  sk2p: <path d="M4 4L16 16M10 10V16" />,
  cdd: <path d="M10 4V16M10 4L4 16M10 4L16 16" />,
  bo: <path d="M4 13C5 6 15 6 16 13" />,
  bobble: <circle cx="10" cy="10" r="5.5" fill="currentColor" />,
};

/** How a cable crosses: the direction the strand in front leans, and how many stitches wait on the cable needle. */
export function crossing({ id, stitch, width }: ChartStitch): { front: "left" | "right"; held: number } | undefined {
  if (id === "lt" || id === "rt") return { front: id === "lt" ? "left" : "right", held: 1 };
  if (width < 2 || stitch.uses !== stitch.makes) return undefined;
  const words = stitch.instructions.toLowerCase();
  const front = /leans left|(in|to the) front/.test(words) ? "left" : /leans right|(in|to the) back/.test(words) ? "right" : undefined;
  if (!front) return undefined;
  const held = Number(/slip (\d+)/.exec(words)?.[1]);
  return { front, held: held > 0 && held < width ? held : Math.floor(width / 2) };
}

/** A stitch as its standard chart symbol. The background is `fill`; the symbol takes the current text colour. */
export function StitchSymbol({ of, fill }: { of: ChartStitch; fill: string }) {
  const { id, stitch, width, named } = of;
  if (id === "none" || (id === "k" && !named)) return null;

  const cable = crossing(of);
  if (cable) {
    const w = width * CELL;
    const h = cable.held * CELL;
    // The held stitches start on the right, because the row is worked from there.
    const toLeft = `${w - h + 3},18 ${w - 3},18 ${h - 3},2 3,2`;
    const toRight = `3,18 ${w - h - 3},18 ${w - 3},2 ${h + 3},2`;
    const [behind, front] = cable.front === "left" ? [toRight, toLeft] : [toLeft, toRight];
    return (
      <g className="kn-symbol">
        <polygon points={behind} fill={fill} />
        <polygon points={front} fill={fill} />
      </g>
    );
  }
  const symbol = SYMBOLS[id];
  if (symbol) return <g className="kn-symbol" transform={`translate(${((width - 1) * CELL) / 2})`}>{symbol}</g>;
  const size = Math.min(11, (width * CELL * 1.6) / stitch.abbr.length);
  return (
    <text className="kn-symbol-text" x={(width * CELL) / 2} y={10 + size * 0.36} fontSize={size} textAnchor="middle">
      {stitch.abbr}
    </text>
  );
}
