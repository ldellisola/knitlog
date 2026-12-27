import { useId, useState } from "react";
import { useSnapshot, useStore } from "../data/context.tsx";

const quietText = { synced: "Synced", syncing: "Syncing", offline: "Offline" };

export function SyncIndicator() {
  const store = useStore();
  const { state, pending, message } = useSnapshot().sync;
  const [open, setOpen] = useState(false);
  const panel = useId();

  if (state !== "error")
    return (
      <span className="ui-sync">
        {quietText[state]}
        {state === "offline" && pending > 0 && `, ${pending} to send`}
      </span>
    );
  return (
    <>
      <button className="ui-sync-problem" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        Not synced
      </button>
      <div id={panel} className="ui-note ui-sync-panel" role="status" hidden={!open}>
        <p>{message ?? "The server could not be reached."}</p>
        <p>
          Everything is saved on this device. {pending > 0 && `${pending} ${pending === 1 ? "change is" : "changes are"} waiting to be sent.`}
        </p>
        <div className="ui-actions">
          <button className="ui-btn" onClick={() => store.syncNow()}>
            Try again
          </button>
          {/* A full page load that the service worker leaves alone, so a login in front of the server can appear. */}
          <a className="ui-btn" href="/sign-in">
            Sign in again
          </a>
        </div>
      </div>
    </>
  );
}
