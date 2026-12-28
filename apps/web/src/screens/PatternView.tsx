import { useId, type ReactNode } from "react";
import { libraryFor, resolvePattern, type Pattern, type ResolvedPattern, type ResolvedStep } from "@knitlog/core";
import { Link, useParams, useSearchParams } from "react-router";
import { findPattern, useSnapshot } from "../data/context.tsx";
import { widestPanel } from "../knit/chart.ts";
import { ChartView } from "../knit/ChartView.tsx";
import { signedStitches } from "../knit/steps.ts";
import { downloadJson } from "../ui/files.ts";
import { capital, count, forSize, rowWord, yarnWeight } from "./words.ts";
import "./screens.css";

export default function PatternView() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const snapshot = useSnapshot();
  if (!snapshot.ready) return <p className="sc-page sc-loading">Opening the pattern</p>;
  const newest = findPattern(snapshot, id!);
  const pattern = findPattern(snapshot, id!, Number(params.get("version")) || undefined) ?? newest;
  if (!pattern || !newest)
    return (
      <main className="sc-page">
        <h1 className="sc-title">This pattern is not here</h1>
        <p>It may have been deleted, or it has not reached this device yet.</p>
        <p>
          <Link to="/patterns">Go to your patterns</Link>
        </p>
      </main>
    );

  const asked = params.get("size");
  const size = asked && pattern.sizes.includes(asked) ? asked : pattern.sizes[0]!;
  const resolved = resolvePattern(pattern, size);
  return (
    <main className="sc-page">
      <Header pattern={pattern} />
      {newest !== pattern && (
        <p className="ui-note">
          This is an older version. <Link to={`/patterns/${pattern.id}?${new URLSearchParams({ size })}`}>Read version {newest.version}</Link>
        </p>
      )}
      {pattern.sizes.length > 1 && <SizePicker pattern={pattern} size={size} onPick={(s) => setParams((old) => new URLSearchParams([...old].filter(([name]) => name !== "size").concat([["size", s]])), { replace: true, preventScrollReset: true })} />}
      <div className="ui-actions">
        {newest === pattern && (
          <Link className="ui-btn ui-btn-primary" to={`/projects/new?${new URLSearchParams({ pattern: pattern.id, size })}`}>
            Start a project
          </Link>
        )}
        <button className="ui-btn" onClick={() => downloadJson(`${pattern.id}.pattern.json`, pattern)}>
          Download JSON
        </button>
      </div>
      {pattern.measurements && <Measurements pattern={pattern} size={size} />}
      <Materials pattern={pattern} size={size} />
      {pattern.notes && (
        <Section title="Notes">
          <Paragraphs text={pattern.notes} />
        </Section>
      )}
      <Section title="Instructions">
        {resolved.parts.map((part) => (
          <section key={part.id} className="sc-part-steps">
            <h3>{part.name}</h3>
            <p className="sc-facts">{capital([part.make > 1 && `make ${part.make}`, part.worked === "round" ? "worked in the round" : "worked flat"].filter((t) => !!t).join(", "))}</p>
            {part.notes && <p>{part.notes}</p>}
            <ol className="sc-steps">
              {part.steps.map((step) => (
                <Step key={step.id} step={step} pattern={resolved} />
              ))}
            </ol>
          </section>
        ))}
      </Section>
      {resolved.charts.length > 0 && (
        <Section title="Charts">
          {resolved.charts.map((chart) => (
            <div key={chart.id} id={`chart-${chart.id}`} className="sc-chart">
              <ChartView pattern={resolved} chart={chart} stitches={widestPanel(resolved, chart)} />
            </div>
          ))}
        </Section>
      )}
      {resolved.stitchPatterns.length > 0 && (
        <Section title="Stitch patterns">
          {resolved.stitchPatterns.map((sp) => (
            <div key={sp.id} id={`stitch-pattern-${sp.id}`} className="sc-stitch-pattern">
              <h3>{sp.name}</h3>
              <ol>
                {sp.rows.map((row, i) => (
                  <li key={i}>{row}</li>
                ))}
              </ol>
            </div>
          ))}
        </Section>
      )}
      <Stitches pattern={pattern} />
      <Source pattern={pattern} />
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="sc-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

const Paragraphs = ({ text }: { text: string }) =>
  text.split(/\n+/).map((line, i) => <p key={i}>{line}</p>);

function Header({ pattern }: { pattern: Pattern }) {
  return (
    <header className="sc-pattern-head">
      <h1 className="sc-title">{pattern.name}</h1>
      <p className="sc-facts">
        {[capital(pattern.kind), pattern.designer && `by ${pattern.designer}`, `version ${pattern.version}`].filter((f) => !!f).join(", ")}
      </p>
      {pattern.description && <Paragraphs text={pattern.description} />}
    </header>
  );
}

function SizePicker({ pattern, size, onPick }: { pattern: Pattern; size: string; onPick: (size: string) => void }) {
  return (
    <fieldset className="sc-sizes">
      <legend className="ui-label">Size</legend>
      {pattern.sizes.map((s) => (
        <label key={s} className="sc-size">
          <input type="radio" name="size" value={s} checked={s === size} onChange={() => onPick(s)} />
          <span>{s}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Measurements({ pattern, size }: { pattern: Pattern; size: string }) {
  const chosen = (s: string) => (s === size && pattern.sizes.length > 1 ? "sc-chosen" : undefined);
  return (
    <Section title="Measurements">
      <div className="sc-table-scroll" tabIndex={0} role="group" aria-label="Measurements in cm">
        <table className="sc-table">
          <thead>
            <tr>
              <th scope="col">cm</th>
              {pattern.sizes.map((s) => (
                <th key={s} scope="col" className={chosen(s)} aria-current={chosen(s) && "true"}>
                  {pattern.sizes.length > 1 ? s : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pattern.measurements!.map((m) => (
              <tr key={m.name}>
                <th scope="row">{m.name}</th>
                {pattern.sizes.map((s) => (
                  <td key={s} className={chosen(s)}>
                    {forSize(m.cm, pattern, s) ?? "–"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function Materials({ pattern, size }: { pattern: Pattern; size: string }) {
  const { gauge } = pattern;
  const gaugeNeedle = pattern.needles.find((n) => n.id === gauge?.needle);
  return (
    <Section title="Materials">
      <h3>Yarn</h3>
      <ul className="sc-yarns">
        {pattern.yarns.map((y) => {
          const metres = forSize(y.metres, pattern, size);
          return (
            <li key={y.id}>
              <span className="ui-swatch" style={{ background: y.colour.hex }} aria-hidden="true" />
              <span>
                {y.colour.name}
                <span className="sc-facts">
                  {capital(yarnWeight(y.weight))}
                  {metres !== undefined && `, about ${metres} m`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="sc-materials">
        <div>
          <dt>Needles</dt>
          {pattern.needles.map((n) => (
            <dd key={n.id}>
              {n.mm} mm{n.use && `, ${n.use}`}
            </dd>
          ))}
        </div>
        {gauge && (
          <div>
            <dt>Gauge</dt>
            <dd>
              {gauge.stitches} sts{gauge.rows && ` and ${gauge.rows} rows`} in {gauge.overCm} cm
              {gauge.in && `, ${gauge.in}`}
              {gaugeNeedle && ` on ${gaugeNeedle.mm}\u00a0mm`}
            </dd>
          </div>
        )}
        {pattern.notions && (
          <div>
            <dt>Also needed</dt>
            {pattern.notions.map((n) => (
              <dd key={n}>{n}</dd>
            ))}
          </div>
        )}
      </dl>
    </Section>
  );
}

function Step({ step, pattern }: { step: ResolvedStep; pattern: ResolvedPattern }) {
  const row = rowWord(step);
  const extent = [
    step.rows !== undefined && count(step.rows, row),
    step.length && `until ${step.length.cm} cm${step.length.from === "part" ? " from the start of the part" : ""}`,
    step.repeat && `${count(step.repeat.times, "time")}${step.repeat.change ? `, ${signed(step.repeat.change)} each time` : ""}`,
  ].filter((t) => !!t);
  return (
    <li>
      <p>{step.text}</p>
      {step.tip && <p className="sc-tip">Tip: {step.tip}</p>}
      {step.work.length > 0 && (
        <ul className="sc-work">
          {step.work.map((w, i) => (
            <li key={i}>
              {w.panels
                ? w.panels
                    .filter((p) => p.stitches > 0)
                    .map((p, j) => (
                      <span key={j}>
                        {j > 0 && ", then "}
                        {count(p.stitches, "st")} <WorkName work={p} pattern={pattern} />
                      </span>
                    ))
                : <WorkName work={w} pattern={pattern} />}
              {w.continues && ", carrying on from where it stopped"}
              {w.loop ? ", repeated to the end of the step" : w.times > 1 ? `, ${w.times} times` : ""}
            </li>
          ))}
        </ul>
      )}
      {step.shaping.map((s, i) => (
        <p key={i} className="sc-shaping">
          {s.text} <span className="sc-facts">{shapingRows(s.events, row)}</span>
        </p>
      ))}
      {(extent.length > 0 || step.stitchCount !== undefined) && (
        <p className="sc-step-facts">
          <span>{capital(extent.join(", "))}</span>
          {step.stitchCount !== undefined && <strong>{count(step.stitchCount, "st")}</strong>}
        </p>
      )}
    </li>
  );
}

const signed = (n: number) => `${n < 0 ? "minus" : "plus"} ${count(Math.abs(n), "st")}`;

function shapingRows(events: { row: number; change: number }[], row: string): string {
  const rows = events.map((e) => e.row);
  const { change } = events[0]!;
  if (events.some((e) => e.change !== change)) return `${capital(row)} ${events.map((e) => `${e.row}: ${signedStitches(e.change)}`).join(`, ${row} `)}`;
  const each = change ? `, ${signedStitches(change)}${rows.length > 1 ? " each time" : ""}` : "";
  if (rows.length === 1) return `On ${row} ${rows[0]}${each}`;
  if (rows.length <= 6) return `On ${row}s ${rows.slice(0, -1).join(", ")} and ${rows.at(-1)}${each}`;
  return `On ${rows.length} ${row}s: ${rows[0]}, ${rows[1]}, ${rows[2]} and so on to ${rows.at(-1)}${each}`;
}

const chartName = (pattern: ResolvedPattern, id: string) => pattern.charts.find((c) => c.id === id)?.name ?? capital(id.replaceAll("-", " "));

function WorkName({ work, pattern }: { work: { chart?: string; stitchPattern?: string }; pattern: ResolvedPattern }) {
  const [params] = useSearchParams();
  const search = params.toString();
  return work.chart ? (
    <Link to={{ search, hash: `chart-${work.chart}` }}>chart {chartName(pattern, work.chart)}</Link>
  ) : (
    <Link to={{ search, hash: `stitch-pattern-${work.stitchPattern}` }}>{pattern.stitchPatterns.find((p) => p.id === work.stitchPattern)?.name}</Link>
  );
}

function Stitches({ pattern }: { pattern: Pattern }) {
  const library = libraryFor(pattern);
  const used = new Set([
    ...(pattern.charts ?? []).flatMap((c) => Object.values(c.legend).map((l) => l.stitch ?? "k")),
    ...Object.keys(pattern.stitches ?? {}),
  ]);
  if (used.size === 0) return null;
  return (
    <Section title="Stitches used">
      <dl className="sc-stitches">
        {[...used].map((id) => {
          const stitch = library[id]!;
          return (
            <div key={id}>
              <dt>
                {stitch.name} <abbr>{stitch.abbr}</abbr>
              </dt>
              <dd>{stitch.instructions}</dd>
              {stitch.wrongSide && <dd className="sc-facts">On the wrong side: {stitch.wrongSide}</dd>}
            </div>
          );
        })}
      </dl>
    </Section>
  );
}

/** "nb" becomes "Norwegian Bokmål"; a name that is already written out stays. */
function languageName(language: string): string {
  try {
    return new Intl.DisplayNames("en", { type: "language" }).of(language) ?? language;
  } catch {
    return language;
  }
}

function Source({ pattern: { source } }: { pattern: Pattern }) {
  if (!source) return null;
  const title = source.title ?? source.url;
  return (
    <Section title="Source">
      {title && <p>{source.url && /^https?:/.test(source.url) ? <a href={source.url}>{title}</a> : title}</p>}
      {source.originalLanguage && <p className="sc-facts">Translated from {languageName(source.originalLanguage)}.</p>}
      {source.notes && <Paragraphs text={source.notes} />}
    </Section>
  );
}
