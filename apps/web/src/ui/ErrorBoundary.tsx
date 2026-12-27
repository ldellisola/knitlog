import { Component, type ReactNode } from "react";
import { useRouteError } from "react-router";

function Crash({ error }: { error: unknown }) {
  return (
    <main className="ui-crash">
      <h1>Something went wrong</h1>
      <p>Your patterns and progress are saved on this device. Reloading usually helps.</p>
      <button className="ui-btn ui-btn-primary" onClick={() => location.reload()}>
        Reload
      </button>
      <details>
        <summary>Details</summary>
        <pre>{error instanceof Error ? (error.stack ?? error.message) : String(error)}</pre>
      </details>
    </main>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: unknown }> {
  override state: { error?: unknown } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? "Unknown error" };
  }
  override render() {
    return this.state.error === undefined ? this.props.children : <Crash error={this.state.error} />;
  }
}

export const RouteCrash = () => <Crash error={useRouteError()} />;
