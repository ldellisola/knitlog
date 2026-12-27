import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { checkProject, formatProblem, isWarning, type Override, type Pattern, type Project } from "@knitlog/core";
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from "react-router";
import { findPattern, useSnapshot, useStore } from "../data/context.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { NumberInput } from "../ui/NumberInput.tsx";
import { downloadJson } from "../ui/files.ts";
import { Adjustments } from "./Adjustments.tsx";
import { describeWarning } from "./adjustments.ts";
import { YarnFields } from "./YarnFields.tsx";
import { projectName, STATUS, withStatus } from "./words.ts";
import "./screens.css";

export default function ProjectForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const snapshot = useSnapshot();
  if (!snapshot.ready) return <p className="sc-page sc-loading">Opening the project</p>;

  if (id) {
    const project = snapshot.projects.find((r) => r.project.id === id)?.project;
    if (!project) return <Missing title="This project is not here" />;
    if (!findPattern(snapshot, project.patternId, project.patternVersion)) return <PatternMissing project={project} />;
    return <Form key={id} saved={project} start={project} />;
  }

  const pattern = findPattern(snapshot, params.get("pattern") ?? "");
  if (!pattern) return <Missing title="Which pattern?" />;
  const asked = params.get("size");
  const size = asked && pattern.sizes.includes(asked) ? asked : pattern.sizes[0]!;
  return (
    <Form
      key={pattern.id}
      start={{
        schemaVersion: "0.1",
        id: `${pattern.id}-${Date.now().toString(36)}`,
        patternId: pattern.id,
        patternVersion: pattern.version,
        size,
        status: "active",
      }}
    />
  );
}

const Missing = ({ title }: { title: string }) => (
  <main className="sc-page">
    <h1 className="sc-title">{title}</h1>
    <div className="ui-actions">
      <Link className="ui-btn" to="/patterns">
        Go to your patterns
      </Link>
      <Link className="ui-btn" to="/">
        Go to your projects
      </Link>
    </div>
  </main>
);

function PatternMissing({ project }: { project: Project }) {
  return (
    <main className="sc-page">
      <h1 className="sc-title">{projectName(project)}</h1>
      <p>
        Its pattern, {project.patternId} version {project.patternVersion}, is not on this device, so there is nothing to edit yet. It arrives with the next sync, or
        you can <Link to="/patterns?import">import it</Link>.
      </p>
      <ProjectFile project={project} />
    </main>
  );
}

/** Leaves out everything that was not filled in. */
function tidy(project: Project): Project {
  const filled = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;
  const yarns = project.yarns?.map(filled).filter((y) => Object.keys(y).length > 1);
  return filled({
    ...project,
    name: project.name?.trim(),
    yarns: yarns?.length ? yarns : undefined,
    needles: project.needles?.length ? project.needles : undefined,
    overrides: project.overrides?.length ? project.overrides : undefined,
  });
}

// Adjustments only make sense for the size and pattern version they were made for.
const TOGETHER: (keyof Project)[] = ["size", "patternVersion", "overrides"];

/** What was changed in the form, on top of what is saved now: another device may have added something since the form was opened. */
function applyChanges(saved: Project, start: Project, edited: Project): Project {
  const isChanged = (key: keyof Project) => JSON.stringify(start[key]) !== JSON.stringify(edited[key]);
  const keys = new Set(Object.keys({ ...start, ...edited }) as (keyof Project)[]);
  const changed = [...keys].filter((key) => isChanged(key) || (TOGETHER.includes(key) && TOGETHER.some(isChanged)));
  const project = tidy({ ...saved, ...Object.fromEntries(changed.map((key) => [key, edited[key]])) });
  return isChanged("status") ? withStatus(project, edited.status) : project;
}

function Form({ saved, start }: { saved?: Project; start: Project }) {
  const store = useStore();
  const snapshot = useSnapshot();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(start);
  const [initial] = useState(() => tidy(start));
  // Adjustments belong to one size. Kept per size here, so that trying another size loses nothing.
  const [overrides, setOverrides] = useState<Record<string, Override[]>>({ [start.size]: start.overrides ?? [] });
  const [confirmSize, setConfirmSize] = useState(false);
  const [error, setError] = useState("");
  const leaving = useRef(false);
  const ids = useId();

  const pattern = findPattern(snapshot, draft.patternId, draft.patternVersion)!;
  const newest = findPattern(snapshot, draft.patternId)!;
  const mine = overrides[draft.size] ?? [];
  const project = tidy({ ...draft, overrides: mine });
  const changed = JSON.stringify(project) !== JSON.stringify(initial);
  const blocker = useBlocker(() => changed && !leaving.current);

  const set = (change: Partial<Project>) => setDraft((d) => ({ ...d, ...change }));
  const problems = checkProject(pattern, project);
  const blocking = problems.filter((p) => !isWarning(p));
  const warnings = problems.filter(isWarning);

  const hasProgress = Object.values(saved?.progress ?? {}).some((p) => p.done || p.row || p.count);
  const lost = saved && saved.size !== draft.size ? (overrides[saved.size]?.length ?? 0) : 0;
  const riskySize = saved !== undefined && saved.size !== draft.size && (hasProgress || lost > 0);
  const sizeWarning = riskySize && (
    <>
      {hasProgress && <p>You have already knitted part of this in size {saved.size}. Your progress is kept, but stitch and row counts will change.</p>}
      {lost > 0 && <p>Your adjustments were made for size {saved.size}, so they are removed when you save.</p>}
    </>
  );

  const save = async () => {
    setConfirmSize(false);
    try {
      await store.saveProject(saved ? applyChanges(saved, initial, project) : withStatus(project, project.status));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    leaving.current = true;
    await navigate(project.status === "active" ? `/projects/${project.id}` : "/", { replace: true });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (riskySize) setConfirmSize(true);
    else void save();
  };

  return (
    <main className="sc-page sc-form-page">
      <header>
        <h1 className="sc-title">{saved ? `Edit ${projectName(saved, pattern)}` : `Start ${pattern.name}`}</h1>
        {saved && (
          <p className="sc-facts">
            Pattern: <Link to={`/patterns/${pattern.id}?${new URLSearchParams({ version: String(pattern.version), size: draft.size })}`}>{pattern.name}</Link>, version {pattern.version}
          </p>
        )}
      </header>
      {newest.version > pattern.version && <NewVersion project={project} newest={newest} onSwitch={() => set({ patternVersion: newest.version })} />}

      <form id={`${ids}-form`} className="sc-form" onSubmit={submit}>
        <div className="sc-fields">
          <div className="ui-field sc-span">
            <label className="ui-label" htmlFor={`${ids}-name`}>
              Name
            </label>
            <input id={`${ids}-name`} className="ui-input" autoComplete="off" placeholder={pattern.name} value={draft.name ?? ""} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor={`${ids}-size`}>
              Size
            </label>
            <select id={`${ids}-size`} className="ui-input" value={draft.size} onChange={(e) => set({ size: e.target.value })}>
              {pattern.sizes.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label className="ui-label" htmlFor={`${ids}-status`}>
              Status
            </label>
            <select id={`${ids}-status`} className="ui-input" value={draft.status} onChange={(e) => set({ status: e.target.value as Project["status"] })}>
              {Object.entries(STATUS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {riskySize && (
          <div className="ui-note" role="status">
            <h2>
              Changing from size {saved.size} to {draft.size}
            </h2>
            {sizeWarning}
          </div>
        )}

        <FormSection title="Yarn" hint="What you really use. All of it is optional.">
          {pattern.yarns.map((yarn) => (
            <YarnFields
              key={yarn.id}
              yarn={yarn}
              pattern={pattern}
              size={draft.size}
              value={draft.yarns?.find((y) => y.for === yarn.id) ?? { for: yarn.id }}
              onChange={(y) => set({ yarns: pattern.yarns.flatMap((p) => (p.id === yarn.id ? [y] : (draft.yarns?.filter((d) => d.for === p.id) ?? []))) })}
            />
          ))}
        </FormSection>

        <FormSection title="Needles" hint="Fill in the size you use if it differs from the pattern.">
          <div className="sc-fields">
            {pattern.needles.map((needle) => {
              const own = draft.needles?.find((n) => n.for === needle.id);
              const others = draft.needles?.filter((n) => n.for !== needle.id) ?? [];
              return (
                <div key={needle.id} className="ui-field">
                  <label className="ui-label" htmlFor={`${ids}-needle-${needle.id}`}>
                    {needle.use ?? (pattern.needles.length > 1 ? `Needle “${needle.id}”` : "Needle")} (mm)
                  </label>
                  <NumberInput
                    id={`${ids}-needle-${needle.id}`}
                    value={own?.mm}
                    placeholder={String(needle.mm)}
                    aria-describedby={`${ids}-needle-${needle.id}-hint`}
                    onChange={(mm) => set({ needles: mm === undefined ? others : [...others, { ...own, for: needle.id, mm }] })}
                  />
                  <span id={`${ids}-needle-${needle.id}-hint`} className="ui-hint">
                    Pattern: {needle.mm} mm
                  </span>
                </div>
              );
            })}
          </div>
        </FormSection>

        <FormSection
          title="Adjustments"
          hint={`Change a number to fit your body or your taste${pattern.sizes.length > 1 ? `, for size ${draft.size}` : ""}. The pattern itself stays as it is.`}
        >
          <Adjustments
            key={`${draft.size} ${draft.patternVersion}`}
            pattern={pattern}
            size={draft.size}
            overrides={mine}
            onChange={(list) => setOverrides({ ...overrides, [draft.size]: list })}
          />
          <div role="status">
            {warnings.length > 0 && (
              <div className="ui-note">
                <h3>The numbers no longer add up</h3>
                <p>You can save anyway. Check these before you knit:</p>
                <ProblemList problems={warnings.map((p) => describeWarning(pattern, draft.size, p))} />
              </div>
            )}
          </div>
        </FormSection>
      </form>

      {saved && (
        <>
          <ProjectFile project={saved} />
          <DeleteProject project={saved} name={projectName(saved, pattern)} />
        </>
      )}

      <div className="sc-savebar">
        <div role="alert">
          {blocking.length > 0 && (
            <div className="ui-note">
              <h2>This cannot be saved yet</h2>
              <ProblemList problems={blocking.map(formatProblem)} />
            </div>
          )}
          {error && <p className="ui-note">Saving did not work: {error}</p>}
        </div>
        <div className="ui-actions">
          <Link className="ui-btn" to={saved ? `/projects/${saved.id}` : `/patterns/${pattern.id}`}>
            Cancel
          </Link>
          <button className="ui-btn ui-btn-primary" form={`${ids}-form`} disabled={blocking.length > 0}>
            {saved ? "Save" : draft.status === "active" ? "Start knitting" : "Save project"}
          </button>
        </div>
      </div>

      {confirmSize && (
        <Confirm title={`Change to size ${draft.size}?`} action={`Save in size ${draft.size}`} onConfirm={save} onClose={() => setConfirmSize(false)}>
          {sizeWarning}
        </Confirm>
      )}
      {blocker.state === "blocked" && (
        <Confirm title="Leave without saving?" action="Leave" cancel="Keep editing" onConfirm={blocker.proceed} onClose={blocker.reset}>
          <p>Your changes to this project are not saved yet.</p>
        </Confirm>
      )}
    </main>
  );
}

function FormSection({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="sc-section" aria-labelledby={id}>
      <div>
        <h2 id={id}>{title}</h2>
        <p className="ui-hint">{hint}</p>
      </div>
      {children}
    </section>
  );
}

const ProblemList = ({ problems }: { problems: string[] }) => (
  <ul>
    {problems.map((p) => (
      <li key={p}>{p}</li>
    ))}
  </ul>
);

function NewVersion({ project, newest, onSwitch }: { project: Project; newest: Pattern; onSwitch: () => void }) {
  const misfits = checkProject(newest, { ...project, patternVersion: newest.version }).filter((p) => !isWarning(p));
  if (misfits.length > 0)
    return (
      <div className="ui-note">
        <h2>Version {newest.version} of the pattern does not fit this project</h2>
        <p>You can keep knitting with version {project.patternVersion}. To switch, these would have to change first:</p>
        <ProblemList problems={misfits.map(formatProblem)} />
      </div>
    );
  return (
    <div className="sc-new-version">
      <h2>Version {newest.version} of the pattern is available</h2>
      <p>Your progress and adjustments fit it. The switch happens when you save.</p>
      <button type="button" className="ui-btn" onClick={onSwitch}>
        Switch to version {newest.version}
      </button>
    </div>
  );
}

const ProjectFile = ({ project }: { project: Project }) => (
  <section className="sc-section">
    <h2>Project file</h2>
    <p className="ui-hint">Everything you saved for this project, with your progress and notes.</p>
    <button type="button" className="ui-btn sc-start" onClick={() => downloadJson(`${project.id}.project.json`, project)}>
      Download JSON
    </button>
  </section>
);

function DeleteProject({ project, name }: { project: Project; name: string }) {
  const store = useStore();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  return (
    <section className="sc-section">
      <h2>Delete this project</h2>
      <button type="button" className="ui-btn sc-start" onClick={() => setAsking(true)}>
        Delete project
      </button>
      {asking && (
        <Confirm
          title={`Delete ${name}?`}
          action="Delete project"
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            await store.deleteProject(project.id);
            await navigate("/", { replace: true });
          }}
        >
          <p>Its progress, yarn, adjustments and notes are removed, here and on the server. The pattern stays in your library.</p>
        </Confirm>
      )}
    </section>
  );
}
