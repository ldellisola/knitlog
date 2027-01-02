import type { Project } from "@knitlog/core";
import { Link, useNavigate } from "react-router";
import { findPattern, useSnapshot, useStore } from "../data/context.tsx";
import { StitchBand } from "../ui/StitchBand.tsx";
import { overview } from "./overview.ts";
import { capital, count, projectName, STATUS, withStatus } from "./words.ts";
import "./screens.css";

const LATER = ["paused", "planned", "finished", "abandoned"] as const;

export default function Projects() {
  const snapshot = useSnapshot();
  if (!snapshot.ready) return <p className="sc-page sc-loading">Opening your projects</p>;

  const projects = snapshot.projects.map((r) => r.project);
  const active = projects.filter((p) => p.status === "active");
  if (!projects.length) return <Empty hasPatterns={snapshot.patterns.length > 0} />;

  return (
    <main className="sc-page">
      <h1 className="sc-title">Projects</h1>
      {active.length === 0 && <p className="sc-lead">Nothing on the needles right now.</p>}
      {active.map((p) => (
        <ActiveProject key={p.id} project={p} />
      ))}
      {LATER.map((status) => {
        const group = projects.filter((p) => p.status === status);
        return (
          group.length > 0 && (
            <section key={status} className="sc-section">
              <h2>{STATUS[status]}</h2>
              <ul className="sc-list">
                {group.map((p) => (
                  <OtherProject key={p.id} project={p} />
                ))}
              </ul>
            </section>
          )
        );
      })}
      <Link className="ui-btn sc-start" to="/patterns">
        Start another project
      </Link>
    </main>
  );
}

function Empty({ hasPatterns }: { hasPatterns: boolean }) {
  return (
    <main className="sc-page">
      <div className="sc-empty">
        <div className="sc-empty-band">
          <StitchBand done={0} total={1} />
        </div>
        <h1>Nothing on the needles yet</h1>
        {hasPatterns ? (
          <p>Pick a pattern, choose your size and yarn, and start knitting.</p>
        ) : (
          <p>Import a pattern first. Then choose your size and yarn, and follow it row by row, also without a connection.</p>
        )}
        <Link className="ui-btn ui-btn-primary" to={hasPatterns ? "/patterns" : "/patterns?import"}>
          {hasPatterns ? "Choose a pattern" : "Import a pattern"}
        </Link>
      </div>
    </main>
  );
}

function ActiveProject({ project }: { project: Project }) {
  const store = useStore();
  const pattern = findPattern(useSnapshot(), project.patternId, project.patternVersion);
  const name = projectName(project, pattern);
  if (!pattern)
    return (
      <article className="sc-project">
        <div className="sc-project-text">
          <h2>{name}</h2>
          <p>
            Its pattern, {project.patternId} version {project.patternVersion}, is not on this device yet. It arrives with the next sync, or you can{" "}
            <Link to="/patterns?import">import it</Link>.
          </p>
        </div>
      </article>
    );

  const { done, total, next } = overview(project, pattern);
  return (
    <article className="sc-project">
      <div className="sc-project-band">
        <StitchBand done={done} total={total} />
      </div>
      <div className="sc-project-text">
        <header className="sc-project-head">
          <h2>{name}</h2>
          <p className="sc-facts">
            {pattern.sizes.length > 1 && `Size ${project.size}, `}
            {done} of {count(total, "step")} done
          </p>
        </header>
        {next ? (
          <div>
            <h3 className="sc-part">{next.part}</h3>
            <p className="sc-next">{next.text}</p>
            {next.at && <p className="sc-at">{next.at}</p>}
          </div>
        ) : (
          <p className="sc-next">Every step is done. Well knitted!</p>
        )}
        <div className="ui-actions sc-project-actions">
          {next ? (
            <Link className="ui-btn ui-btn-primary" to={`/projects/${project.id}`} viewTransition aria-label={`Continue ${name}`}>
              {done || next.at ? "Continue" : "Start knitting"}
            </Link>
          ) : (
            <button className="ui-btn ui-btn-primary" onClick={() => store.saveProject(withStatus(project, "finished"))}>
              Mark as finished
            </button>
          )}
          <Link className="ui-btn ui-btn-quiet" to={`/projects/${project.id}/edit`} aria-label={`Edit ${name}`}>
            Edit
          </Link>
        </div>
      </div>
    </article>
  );
}

function OtherProject({ project }: { project: Project }) {
  const store = useStore();
  const navigate = useNavigate();
  const pattern = findPattern(useSnapshot(), project.patternId, project.patternVersion);
  const name = projectName(project, pattern);
  const steps = pattern && overview(project, pattern);
  const action = { planned: "start", paused: "resume" }[project.status as string];

  const facts = [
    pattern && pattern.name !== name && pattern.name,
    pattern && pattern.sizes.length > 1 && `size ${project.size}`,
    project.status === "finished" ? project.finishedOn && `finished ${formatDate(project.finishedOn)}` : steps && `${steps.done} of ${count(steps.total, "step")} done`,
  ].filter((f) => !!f);

  return (
    <li className="sc-row">
      <Link className="sc-row-link" to={pattern ? `/projects/${project.id}` : `/projects/${project.id}/edit`}>
        <span className="sc-row-name">{name}</span>
        <span className="sc-facts">{capital(facts.join(", "))}</span>
      </Link>
      {action && pattern && (
        <button
          className="ui-btn"
          aria-label={`${capital(action)} ${name}`}
          onClick={async () => {
            await store.saveProject(withStatus(project, "active"));
            await navigate(`/projects/${project.id}`);
          }}
        >
          {capital(action)}
        </button>
      )}
    </li>
  );
}

const formatDate = (day: string) => new Date(`${day}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
