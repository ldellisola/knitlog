const COLUMNS = 32;
const ROWS = 5;
const W = 10;
const H = 8;

/** One knit stitch, 10 wide: two leaning legs that meet at the bottom. */
export const stitch = (column: number, row: number): string => {
  const x = column * W;
  const y = row * H;
  return `M${x + 0.6} ${y}l4.1 5.2v4.6l-4.1-5.2zM${x + 9.4} ${y}l-4.1 5.2v4.6l4.1-5.2z`;
};

/** Small diamonds in the accent colour. */
const isMotif = (column: number, row: number) => Math.abs((column % 4) - 2) + Math.abs(row - 2) === 1;

/** Progress as knitting: the pattern appears stitch by stitch. Always put the numbers in text next to it. */
export function StitchBand({ done, total }: { done: number; total: number }) {
  // Partly done always shows, and only finished fills the band.
  const share = total ? done / total : 0;
  const knitted = done > 0 && done < total ? Math.min(COLUMNS - 1, Math.max(1, Math.round(share * COLUMNS))) : share * COLUMNS;
  const paths = { todo: "", done: "", accent: "" };
  for (let c = 0; c < COLUMNS; c++)
    for (let r = 0; r < ROWS; r++) paths[c >= knitted ? "todo" : isMotif(c, r) ? "accent" : "done"] += stitch(c, r);
  return (
    <svg className="ui-band" viewBox={`0 0 ${COLUMNS * W} ${ROWS * H + 2}`} aria-hidden="true">
      <path className="ui-stitch-todo" d={paths.todo} />
      <path className="ui-stitch-done" d={paths.done} />
      <path className="ui-stitch-accent" d={paths.accent} />
    </svg>
  );
}
