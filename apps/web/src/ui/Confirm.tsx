import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface Props {
  title: string;
  children: ReactNode;
  /** Label of the button that goes ahead. Without it, the dialog only explains. */
  action?: string;
  cancel?: string;
  onConfirm?: () => void | Promise<void>;
  onClose: () => void;
}

export function Confirm({ title, children, action, cancel = "Cancel", onConfirm, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const titleId = useId();
  useEffect(() => dialog.current!.showModal(), []);

  const confirm = async () => {
    try {
      await onConfirm?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <dialog ref={dialog} className="ui-dialog" aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId}>{title}</h2>
      <div className="ui-dialog-body">
        {children}
        {error && <p role="alert">That did not work: {error}</p>}
      </div>
      <div className="ui-actions">
        {/* First, so that it has the focus when the dialog opens. */}
        <button type="button" className="ui-btn" onClick={() => dialog.current!.close()}>
          {cancel}
        </button>
        {action && (
          <button type="button" className="ui-btn ui-btn-primary" onClick={confirm}>
            {action}
          </button>
        )}
      </div>
    </dialog>
  );
}
