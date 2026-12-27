import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { carriedOver, guideRow, listSteps, resolvePattern, type Pattern, type ProjectRecord, type StepProgress } from "@knitlog/core";
import { findPattern, useSnapshot, useStore } from "../data/context.tsx";
import { copyName, projectName, rowWord, withStatus } from "../screens/words.ts";
import { StitchBand } from "../ui/StitchBand.tsx";
import { withProjectYarns } from "./chart.ts";
import { Bar, Counter, RepeatCounter } from "./Counter.tsx";
import { Details } from "./Details.tsx";
import { useChosenStep, usePreference, useProgress, useWakeLock } from "./hooks.ts";
import { Direction, PatternRows, Shaping } from "./RowView.tsx";
import { StepList } from "./StepList.tsx";
import { currentStep, describeOverrides, hasRows, isWorkedOut, stepAfter, stitches } from "./steps.ts";
import "./knit.css";

export default function Knit() {
  const { id } = useParams();
  const snapshot = useSnapshot();
  const record = snapshot.projects.find((r) => r.project.id === id);

  if (!snapshot.ready)
    return (
      <main className="kn-page">
        <p className="kn-quiet" role="status">
          Opening your knitting
        </p>
      </main>
    );
  if (!record)
    return (
      <Message title="This project is not here">
        <p>It may have been deleted, or not have reached this device yet.</p>
        <Link className="ui-btn" to="/">
          All projects
        </Link>
      </Message>
    );
  const { project } = record;
  const pattern = findPattern(snapshot, project.patternId, project.patternVersion);
  if (!pattern)
    return (
      <Message title="The pattern is missing">
        <p>
          {projectName(project)} follows version {project.patternVersion} of “{project.patternId}”, which is not on this device. Your progress is safe. Import the pattern
          again to go on.
        </p>
        <Link className="ui-btn" to="/patterns">
          Go to patterns
        </Link>
      </Message>
    );
  if (!pattern.sizes.includes(project.size))
    return (
      <Message title="Choose a size">
        <p>
          The pattern has no size “{project.size}”. It comes in {pattern.sizes.join(", ")}.
        </p>
        <Link className="ui-btn" to={`/projects/${project.id}/edit`}>
          Edit project
        </Link>
      </Message>
    );
  return <Follow key={project.id} record={record} original={pattern} />;
}

const Message = ({ title, children }: { title: string; children: ReactNode }) => (
  <main className="kn-page kn-message">
    <h1>{title}</h1>
    {children}
  </main>
);

/** Scrolls when the current row of the first chart is off the screen or behind the bar. */
function showChartRow() {
  const row = document.querySelector(".kn-chart-now rect")?.getBoundingClientRect();
  const bar = document.querySelector(".kn-bar")?.getBoundingClientRect();
  if (!row || !bar) return;
  const gap = row.height;
  if (row.bottom + gap > bar.top) window.scrollBy(0, row.bottom + gap - bar.top);
  else if (row.top < gap) window.scrollBy(0, row.top - gap);
}

function Follow({ record: { project }, original }: { record: ProjectRecord; original: Pattern }) {
  const store = useStore();
  const pattern = useMemo(() => withProjectYarns(resolvePattern(original, project.size, project.overrides), project), [original, project]);
  const steps = useMemo(() => listSteps(pattern), [pattern]);
  const { progress, read, update, failed } = useProgress(project.id, project.progress);
  // In the address, so that a reload or a phone that drops the page comes back to the same place.
  // step: one that is only being looked at.
  const [params, setParams] = useSearchParams();
  const [chosen, choose] = useChosenStep(project.id);
  const [sheet, setSheet] = useState<"steps" | "details">();
  const [justDone, setJustDone] = useState<string>();
  const [awake, setAwake] = usePreference("awake", true);
  const [showWritten, setShowWritten] = usePreference("written-rows", true);
  useWakeLock(awake);

  const current = currentStep(pattern, progress, chosen);
  const viewed = steps.find((s) => s.key === params.get("step")) ?? current;
  const isCurrent = viewed?.key === current?.key;
  const name = projectName(project, original);
  useEffect(() => {
    document.title = `${name}, Knitlog`;
  }, [name]);

  const rowsDone = viewed && read(viewed.key).row;
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(viewed?.key);
  useEffect(() => {
    if (shown.current !== viewed?.key) {
      shown.current = viewed?.key;
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
    showChartRow();
  }, [viewed?.key, rowsDone]);

  const look = (step: string | null) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (step) next.set("step", step);
        else next.delete("step");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const record = (key: string, change: StepProgress) => {
    update(key, change);
    // Knitting it makes it active. If that cannot be saved, the next row tries again.
    if (project.status === "planned" || project.status === "paused") store.saveProject(withStatus(project, "active")).catch(() => {});
  };
  const setDone = (key: string, done: boolean) => {
    record(key, { done });
    setJustDone(done ? key : undefined);
    if (done && chosen === key) {
      choose(stepAfter(pattern, { ...progress, [key]: { done: true } }, key) ?? null);
      if (isCurrent) look(null);
    }
  };
  const undoDone = (key: string) => {
    record(key, { done: false });
    setJustDone(undefined);
    choose(key);
    look(null);
  };

  const undone = steps.find((s) => s.key === justDone);
  const toolbar = (
    <header className="kn-top">
      <h1>
        {name}
        <span>Size {project.size}</span>
      </h1>
      <div className="kn-tools">
        <button type="button" onClick={() => setSheet("steps")}>
          All steps
        </button>
        <button type="button" onClick={() => setSheet("details")}>
          Details
        </button>
        {"wakeLock" in navigator && (
          <button type="button" className="kn-awake" onClick={() => setAwake(!awake)}>
            Screen {awake ? "stays on" : "may sleep"}
          </button>
        )}
      </div>
    </header>
  );
  const messages = (
    <>
      {failed && (
        <p className="ui-note" role="alert">
          The last change could not be saved on this device. Reload the page to see what was kept.
        </p>
      )}
      <div className="kn-status" role="status">
        {undone && (
          <div className="kn-just-done">
            <p>
              Done: <span>{undone.step.text}</span>
            </p>
            <button type="button" className="ui-btn ui-btn-quiet" onClick={() => undoDone(undone.key)}>
              Undo step done
            </button>
          </div>
        )}
      </div>
    </>
  );
  const sheets = (
    <>
      {sheet === "steps" && (
        <StepList
          pattern={pattern}
          progress={progress}
          current={current?.key}
          onDone={setDone}
          onClose={() => setSheet(undefined)}
          onOpen={(key) => {
            setSheet(undefined);
            setJustDone(undefined);
            look(key === current?.key ? null : key);
          }}
        />
      )}
      {sheet === "details" && <Details pattern={pattern} project={project} step={viewed} onClose={() => setSheet(undefined)} />}
    </>
  );

  if (!viewed)
    return (
      <main className="kn-page">
        {toolbar}
        {messages}
        <Finished record={{ project }} steps={steps.length} heading={heading} />
        {sheets}
      </main>
    );

  const { step, key } = viewed;
  const at: StepProgress = read(key);
  const part = pattern.parts.find((p) => p.id === viewed.part)!;
  const own = steps.filter((s) => s.part === viewed.part && s.copy === viewed.copy);
  const row = (at.row ?? 0) + 1;
  const rowsLeft = hasRows(step) && !isWorkedOut(step, at) && !at.done;
  const carried = carriedOver(pattern, viewed, progress);
  const guide = rowsLeft ? guideRow(pattern, step, row, carried) : undefined;
  const next = guide && (step.rows === undefined || row < step.rows) ? guideRow(pattern, step, row + 1, carried) : undefined;
  const hasChart = guide?.patterns.some((p) => p.chart) ?? false;
  const changes = describeOverrides(project.overrides, viewed);
  const notes = project.notes?.filter((n) => n.part === viewed.part && n.step === step.id) ?? [];
  const change = (progressChange: StepProgress) => {
    setJustDone(undefined);
    record(key, progressChange);
  };

  return (
    <main className="kn-page">
      {toolbar}
      {messages}
      <div className={hasChart ? "kn-step kn-step-wide" : "kn-step"} key={key}>
        <section className="kn-now" aria-labelledby="kn-step-title">
          <p className="kn-where">
            <span>{copyName(part, viewed.copy)}</span>
            Step {own.findIndex((s) => s.key === key) + 1} of {own.length}
            {!isCurrent && (at.done ? ", done" : ", not the current step")}
          </p>
          <h2 id="kn-step-title" ref={heading} tabIndex={-1}>
            {step.text}
          </h2>
          {changes.map((text) => (
            <p className="kn-change" key={text}>
              <strong>Your change:</strong> {text}
            </p>
          ))}
          {step.tip && <p className="kn-tip">{step.tip}</p>}
          {(step.length || step.stitchCount !== undefined) && (
            <dl className="kn-facts">
              {step.length && (
                <div>
                  <dt>Work until</dt>
                  <dd>
                    {step.length.cm} cm <small>from the start of the {step.length.from}</small>
                  </dd>
                </div>
              )}
              {step.stitchCount !== undefined && (
                <div>
                  <dt>After this step</dt>
                  <dd>{stitches(step.stitchCount)}</dd>
                </div>
              )}
            </dl>
          )}
          {step.repeat && hasRows(step) && isCurrent && <RepeatCounter step={step} at={at} onChange={change} />}
        </section>

        {guide && (
          <section className="kn-row" aria-label={`This ${rowWord(step)}`}>
            {!isCurrent && (
              <p className="kn-row-title">
                {rowWord(step) === "round" ? "Round" : "Row"} {row}
                {step.rows !== undefined && ` of ${step.rows}`}
              </p>
            )}
            <Shaping guide={guide} next={next} step={step} />
            {guide.patterns.length > 0 && (
              <>
                <div className="kn-row-head">
                  <Direction side={guide.patterns[0]!.side} step={step} hasChart={hasChart} />
                  {hasChart && (
                    <label className="kn-toggle">
                      <input type="checkbox" aria-label="Written row" checked={showWritten} onChange={(e) => setShowWritten(e.target.checked)} />
                      Written
                    </label>
                  )}
                </div>
                <PatternRows pattern={pattern} step={step} rows={guide.patterns} showWritten={showWritten} />
              </>
            )}
          </section>
        )}

        {(notes.length > 0 || !isCurrent) && (
          <section className="kn-after">
            {notes.map((note, i) => (
              <p className="kn-note" key={i}>
                <strong>Your note:</strong> {note.text}
              </p>
            ))}
            {!isCurrent && (
              <div className="ui-actions">
                {!at.done && (
                  <button
                    type="button"
                    className="ui-btn"
                    onClick={() => {
                      choose(key);
                      look(null);
                    }}
                  >
                    Knit this step now
                  </button>
                )}
                <button type="button" className="ui-btn" onClick={() => setDone(key, !at.done)}>
                  {at.done ? "Mark as not done" : "Mark step done"}
                </button>
              </div>
            )}
          </section>
        )}
      </div>
      {isCurrent ? (
        <Counter key={`bar ${key}`} step={step} at={at} extra={guide?.shaping.map((s) => s.text).join(" ")} onChange={change} onDone={() => setDone(key, true)} />
      ) : (
        <Bar>
          <button type="button" className="kn-main-btn" onClick={() => look(null)}>
            {current ? "Back to current" : "Back"}
          </button>
        </Bar>
      )}
      {sheets}
    </main>
  );
}

function Finished({ record: { project }, steps, heading }: { record: Pick<ProjectRecord, "project">; steps: number; heading: RefObject<HTMLHeadingElement | null> }) {
  const store = useStore();
  const [failed, setFailed] = useState(false);
  const finished = project.status === "finished";
  return (
    <section className="kn-finished">
      <div className="kn-finished-band">
        <StitchBand done={1} total={1} />
      </div>
      <h2 ref={heading} tabIndex={-1}>
        Every step is done. Well knitted.
      </h2>
      {finished ? (
        <p>
          {steps} steps{project.finishedOn && `, finished on ${new Date(`${project.finishedOn}T12:00`).toLocaleDateString("en-GB", { dateStyle: "long" })}`}.
        </p>
      ) : (
        <>
          <p>Mark the project as finished today, or open the step list if something is left to do.</p>
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            onClick={() => store.saveProject(withStatus(project, "finished")).catch(() => setFailed(true))}
          >
            Mark project finished
          </button>
          {failed && <p role="alert">That could not be saved. Try again.</p>}
        </>
      )}
    </section>
  );
}
