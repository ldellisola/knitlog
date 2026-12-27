import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { Project, ResolvedPattern, StepRef } from "@knitlog/core";
import { useStore } from "../data/context.tsx";
import { capital, count, today, yarnWeight } from "../screens/words.ts";
import { isFlat, symbolsIn, type ChartStitch } from "./chart.ts";
import { StitchHelp, StitchSwatch } from "./ChartView.tsx";
import { useSaved } from "./hooks.ts";
import { Sheet } from "./Sheet.tsx";

interface Props {
  pattern: ResolvedPattern;
  project: Project;
  /** The step on screen, for new notes. */
  step?: StepRef;
  onClose: () => void;
}

/** What is needed now and then: materials, stitches and notes. */
export function Details({ pattern, project, step, onClose }: Props) {
  return (
    <Sheet title="Details" onClose={onClose}>
      <Notes pattern={pattern} project={project} step={step} />
      <Materials pattern={pattern} project={project} />
      <Stitches pattern={pattern} />
      {pattern.notes && (
        <section className="kn-section">
          <h3>From the pattern</h3>
          <p>{pattern.notes}</p>
        </section>
      )}
      <Link className="ui-btn" to={`/projects/${project.id}/edit`}>
        Edit project
      </Link>
    </Sheet>
  );
}

function Materials({ pattern, project }: Omit<Props, "onClose">) {
  return (
    <section className="kn-section">
      <h3>Materials</h3>
      <ul className="kn-materials">
        {pattern.yarns.map((yarn) => {
          const own = project.yarns?.find((y) => y.for === yarn.id);
          const name = [own?.brand, own?.name].filter(Boolean).join(" ");
          const more = [own?.fibre, own?.balls && count(own.balls, "ball"), own?.dyeLot && `dye lot ${own.dyeLot}`].filter(Boolean).join(", ");
          return (
            <li key={yarn.id}>
              <span className="ui-swatch" style={{ background: yarn.colour.hex }} />
              <div>
                <strong>{[name, own?.shade ?? yarn.colour.name].filter(Boolean).join(", ")}</strong>
                <span>{more || `${capital(yarnWeight(yarn.weight))} weight`}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <ul className="kn-plain">
        {pattern.needles.map((needle) => {
          const own = project.needles?.find((n) => n.for === needle.id);
          return (
            <li key={needle.id}>
              {own?.mm ?? needle.mm} mm needles{needle.use && `, ${needle.use}`}
              {own && own.mm !== needle.mm && ` (the pattern says ${needle.mm} mm)`}
              {own?.notes && `. ${own.notes}`}
            </li>
          );
        })}
        {pattern.notions?.map((notion) => <li key={notion}>{notion}</li>)}
        {pattern.gauge && (
          <li>
            Gauge: {pattern.gauge.stitches} sts{pattern.gauge.rows && ` and ${pattern.gauge.rows} rows`} in {pattern.gauge.overCm} cm
            {pattern.gauge.in && `, ${pattern.gauge.in}`}
          </li>
        )}
      </ul>
    </section>
  );
}

function Stitches({ pattern }: { pattern: ResolvedPattern }) {
  const used = new Map<string, { stitch: ChartStitch; flat: boolean }>();
  for (const chart of pattern.charts)
    for (const stitch of symbolsIn(pattern, chart)) {
      if (stitch.id === "none") continue;
      const flat = isFlat(pattern, chart) || (used.get(stitch.id)?.flat ?? false);
      used.set(stitch.id, { stitch: { ...(used.get(stitch.id)?.stitch ?? stitch), named: true }, flat });
    }
  if (used.size === 0) return null;
  return (
    <section className="kn-section">
      <h3>Stitches</h3>
      <dl className="kn-stitches">
        {[...used.values()].map(({ stitch, flat }) => (
          <div key={stitch.id}>
            <dt>
              <StitchSwatch stitch={stitch} fill={pattern.yarns.find((y) => y.id === stitch.yarn)!.colour.hex} />
              {stitch.stitch.name} ({stitch.stitch.abbr})
            </dt>
            <dd>
              <StitchHelp stitch={stitch} flat={flat} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Notes({ pattern, project, step }: Omit<Props, "onClose">) {
  const store = useStore();
  // Kept until it is added, because a sheet closes easily.
  const [draft, setText] = useSaved(`note:${project.id}`);
  const text = draft ?? "";
  const [aboutStep, setAboutStep] = useState(step !== undefined);
  const [removing, setRemoving] = useState<number>();
  const [failed, setFailed] = useState(false);
  const notes = project.notes ?? [];

  const save = async (next: NonNullable<Project["notes"]>) => {
    try {
      await store.saveProject({ ...project, notes: next });
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const about = aboutStep && step ? { part: step.part, step: step.step.id } : {};
    if (await save([...notes, { text: text.trim(), on: today(), ...about }])) setText("");
  };

  return (
    <section className="kn-section">
      <h3>Notes</h3>
      <ul className="kn-notes">
        {notes.map((note, i) => {
          const part = pattern.parts.find((p) => p.id === note.part)?.name;
          return (
            <li key={i}>
              <div>
                <p>{note.text}</p>
                <span className="kn-quiet">{[part, note.on].filter(Boolean).join(", ")}</span>
              </div>
              {removing === i ? (
                <div className="ui-actions">
                  <button type="button" className="ui-btn" onClick={() => setRemoving(undefined)}>
                    Keep
                  </button>
                  <button
                    type="button"
                    className="ui-btn ui-btn-primary"
                    onClick={async () => {
                      if (await save(notes.filter((_, n) => n !== i))) setRemoving(undefined);
                    }}
                  >
                    Remove note
                  </button>
                </div>
              ) : (
                <button type="button" className="ui-btn ui-btn-quiet" aria-label={`Remove note: ${note.text}`} onClick={() => setRemoving(i)}>
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <form className="kn-note-form" onSubmit={add}>
        <label className="ui-field">
          <span className="ui-label">New note</span>
          <textarea className="ui-input" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {step && (
          <label className="kn-about">
            <input type="checkbox" checked={aboutStep} onChange={(e) => setAboutStep(e.target.checked)} />
            Show it with this step
          </label>
        )}
        <button type="submit" className="ui-btn">
          Add note
        </button>
        {failed && <p role="alert">The note could not be saved. Try again.</p>}
      </form>
    </section>
  );
}
