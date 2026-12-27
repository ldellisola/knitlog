import { useId, useRef, useState, type DragEvent } from "react";
import { formatProblem, type Problem } from "@knitlog/core";
import { Link } from "react-router";
import { useStore } from "../data/context.tsx";
import type { ImportResult } from "../data/types.ts";
import { copyText } from "../ui/files.ts";
import { count } from "./words.ts";
import { groupProblems, problemsForClaude, readJson } from "./importText.ts";

type Outcome = { input: unknown; result: ImportResult } | { error: string };

export function ImportPattern() {
  const store = useStore();
  const [text, setText] = useState("");
  const [outcome, setOutcome] = useState<Outcome>();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const textId = useId();

  const send = async (input: unknown, asVersion?: number) => {
    setBusy(true);
    try {
      const result = await store.importPattern(input, asVersion ? { asVersion } : undefined);
      setOutcome({ input, result });
      if (result.ok) setText("");
    } catch (e) {
      setOutcome({ error: `The pattern could not be saved: ${e instanceof Error ? e.message : e}` });
    } finally {
      setBusy(false);
    }
  };
  const read = async (source: string) => {
    const json = readJson(source);
    if ("error" in json) setOutcome(json);
    else await send(json.value);
  };
  const readFile = async (f?: File) => f && read(await f.text());
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void readFile(e.dataTransfer.files[0]);
  };

  return (
    <section
      className="sc-import"
      aria-labelledby={`${textId}-title`}
      data-dragging={dragging || undefined}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <h2 id={`${textId}-title`}>Import a pattern</h2>
      <div className="sc-import-file">
        <button className="ui-btn ui-btn-primary" disabled={busy} onClick={() => file.current!.click()}>
          Choose a file
        </button>
        <span className="ui-hint sc-wide-only">or drop a .json file here</span>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label="Pattern file"
          hidden
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = ""; // so that the same file can be chosen again after a correction
          }}
        />
      </div>
      <form
        className="ui-field"
        onSubmit={(e) => {
          e.preventDefault();
          void read(text);
        }}
      >
        <label className="ui-label" htmlFor={textId}>
          Or paste the pattern
        </label>
        <textarea
          id={textId}
          className="ui-input sc-paste"
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          placeholder="{ … }"
        />
        <button className="ui-btn sc-start" disabled={busy || !text.trim()}>
          Import pasted text
        </button>
      </form>
      <div aria-live="polite">{outcome && <Outcome outcome={outcome} onSend={send} busy={busy} />}</div>
    </section>
  );
}

function Outcome({ outcome, onSend, busy }: { outcome: Outcome; onSend: (input: unknown, asVersion: number) => void; busy: boolean }) {
  if ("error" in outcome)
    return (
      <div className="ui-note">
        <h3>Not imported</h3>
        <p>{outcome.error}</p>
      </div>
    );
  const { input, result } = outcome;
  if (result.ok) {
    const { id, name, version } = result.pattern;
    const title = { added: `${name} is in your library`, "new-version": `Version ${version} of ${name} is added`, unchanged: `You already have ${name}` };
    return (
      <div className="sc-imported">
        <h3>{title[result.status]}</h3>
        {result.status === "unchanged" && <p>Nothing in it has changed.</p>}
        {result.status === "new-version" && <p>Projects keep the version they started with until you switch them.</p>}
        <div className="ui-actions">
          <Link className="ui-btn" to={`/patterns/${id}`}>
            Read the pattern
          </Link>
          <Link className="ui-btn" to={`/projects/new?pattern=${id}`}>
            Start a project
          </Link>
        </div>
      </div>
    );
  }
  if (result.reason === "conflict") {
    const { name, version } = input as { name: string; version: number };
    return (
      <div className="ui-note">
        <h3>
          You already have version {version} of {name}, with different content
        </h3>
        <p>Add this one as version {result.nextVersion} to keep both. Nothing you have now is replaced.</p>
        <button className="ui-btn" disabled={busy} onClick={() => onSend(input, result.nextVersion)}>
          Add as version {result.nextVersion}
        </button>
      </div>
    );
  }
  return <Problems problems={result.problems} input={input} />;
}

function Problems({ problems, input }: { problems: Problem[]; input: unknown }) {
  const [copied, setCopied] = useState("");
  const copy = () =>
    copyText(problemsForClaude(problems, input)).then(
      () => setCopied("Copied. Paste it in the chat that wrote the pattern."),
      () => setCopied("Copying did not work. Select the text below instead."),
    );
  return (
    <div className="ui-note">
      <h3>Not imported: {count(problems.length, "problem")} to correct</h3>
      <button className="ui-btn" onClick={copy}>
        Copy problems for Claude
      </button>
      <p role="status">{copied}</p>
      {groupProblems(problems, input).map((group) => (
        <div key={group.title}>
          <h4>{group.title}</h4>
          <ul>
            {group.problems.map((p, i) => (
              <li key={i}>{formatProblem(p)}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
