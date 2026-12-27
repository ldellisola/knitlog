import { useRegisterSW } from "virtual:pwa-register/react";

/** Offers a new version, and never reloads on its own: that could happen in the middle of a row. */
export function UpdateBanner() {
  const {
    needRefresh: [ready, setReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // An installed app can stay open for weeks without the browser looking for updates.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") registration?.update().catch(() => {});
      });
    },
  });
  if (!ready) return null;
  return (
    <div className="ui-update" role="status">
      <span>New version ready</span>
      <button className="ui-btn" onClick={() => updateServiceWorker()}>
        Reload
      </button>
      <button className="ui-btn ui-btn-quiet" onClick={() => setReady(false)}>
        Later
      </button>
    </div>
  );
}
