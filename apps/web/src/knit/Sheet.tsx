import { useEffect, useId, useRef, type ReactNode } from "react";

/** A panel over the page: from the bottom on a phone, from the side on a wide screen. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current!.showModal();
    document.documentElement.classList.add("kn-no-scroll");
    return () => document.documentElement.classList.remove("kn-no-scroll");
  }, []);
  return (
    <dialog
      ref={dialog}
      className="kn-sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className="kn-sheet-inner">
        <header className="kn-sheet-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ui-btn ui-btn-quiet" onClick={onClose}>
            Close
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
