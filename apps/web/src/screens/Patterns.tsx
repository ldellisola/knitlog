import { useState } from "react";
import type { Pattern } from "@knitlog/core";
import { Link, useSearchParams } from "react-router";
import { findPattern, useSnapshot, useStore } from "../data/context.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { ImportPattern } from "./ImportPattern.tsx";
import { capital, projectName } from "./words.ts";
import "./screens.css";

export default function Patterns() {
  const snapshot = useSnapshot();
  const [params, setParams] = useSearchParams();
  const [deleting, setDeleting] = useState<Pattern>();
  // Stays open after the first import, to show the result.
  const [startedEmpty, setStartedEmpty] = useState<boolean>();
  if (!snapshot.ready) return <p className="sc-page sc-loading">Opening your patterns</p>;
  if (startedEmpty === undefined) setStartedEmpty(snapshot.patterns.length === 0);

  const patterns = [...new Set(snapshot.patterns.map((s) => s.pattern.id))]
    .map((id) => findPattern(snapshot, id)!)
    .sort((a, b) => a.name.localeCompare(b.name));
  const importing = params.has("import") || startedEmpty || patterns.length === 0;

  return (
    <main className="sc-page">
      <div className="sc-title-row">
        <h1 className="sc-title">Patterns</h1>
        {!importing && (
          <button className="ui-btn" onClick={() => setParams({ import: "" }, { replace: true })}>
            Import a pattern
          </button>
        )}
      </div>
      {importing && <ImportPattern />}
      {patterns.length === 0 ? (
        <p className="sc-lead">Your library is empty. Patterns you import stay on this device and on your own server.</p>
      ) : (
        <ul className="sc-list">
          {patterns.map((p) => (
            <li key={p.id} className="sc-row">
              <Link className="sc-row-link" to={`/patterns/${p.id}`}>
                <span className="sc-row-name">{p.name}</span>
                <span className="sc-facts">
                  {[capital(p.kind), p.designer && `by ${p.designer}`, p.sizes.length > 1 ? `sizes ${p.sizes.join(", ")}` : p.sizes[0], p.version > 1 && `version ${p.version}`]
                    .filter((f) => !!f)
                    .join(", ")}
                </span>
                <span className="sc-swatches">
                  {p.yarns.map((y) => (
                    <span key={y.id} className="ui-swatch" style={{ background: y.colour.hex }} role="img" aria-label={y.colour.name} />
                  ))}
                </span>
              </Link>
              <button className="ui-btn ui-btn-quiet" aria-label={`Delete ${p.name}`} onClick={() => setDeleting(p)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      {deleting && <DeletePattern pattern={deleting} onClose={() => setDeleting(undefined)} />}
    </main>
  );
}

function DeletePattern({ pattern, onClose }: { pattern: Pattern; onClose: () => void }) {
  const store = useStore();
  const using = useSnapshot()
    .projects.map((r) => r.project)
    .filter((p) => p.patternId === pattern.id);
  if (using.length > 0)
    return (
      <Confirm title={`${pattern.name} is in use`} cancel="Close" onClose={onClose}>
        <p>A project needs its pattern to show you the next step. Delete these projects first:</p>
        <ul>
          {using.map((p) => (
            <li key={p.id}>
              <Link to={`/projects/${p.id}/edit`}>{projectName(p, pattern)}</Link>
            </li>
          ))}
        </ul>
      </Confirm>
    );
  return (
    <Confirm
      title={`Delete ${pattern.name}?`}
      action="Delete pattern"
      onClose={onClose}
      onConfirm={async () => {
        await store.deletePattern(pattern.id);
        onClose();
      }}
    >
      <p>All its versions are removed, here and on the server. Download it first if you may want it back.</p>
    </Confirm>
  );
}
