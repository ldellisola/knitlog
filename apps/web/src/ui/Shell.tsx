import { useEffect } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { SyncIndicator } from "./SyncIndicator.tsx";
import { UpdateBanner } from "./UpdateBanner.tsx";
import "./shell.css";

export default function Shell() {
  const { pathname } = useLocation();
  // Knitting and editing a project need the room, and have their own actions at the bottom.
  const focused = pathname.startsWith("/projects/");

  useEffect(() => {
    if (!focused) document.title = pathname.startsWith("/patterns") ? "Patterns, Knitlog" : "Knitlog";
  }, [pathname, focused]);

  return (
    <div className={focused ? "ui-shell ui-shell-focused" : "ui-shell"}>
      <header className="ui-header">
        <div className="ui-header-row">
          {focused ? (
            <Link className="ui-back" to="/">
              Projects
            </Link>
          ) : (
            <>
              <Link className="ui-wordmark" to="/">
                Knitlog
              </Link>
              <nav className="ui-nav" aria-label="Main">
                <NavLink to="/" end>
                  Projects
                </NavLink>
                <NavLink to="/patterns">Patterns</NavLink>
              </nav>
            </>
          )}
          <SyncIndicator />
        </div>
      </header>
      <UpdateBanner />
      <ErrorBoundary key={pathname}>
        <Outlet />
      </ErrorBoundary>
      {/* Every full page load has the key "default", so tell those apart by page. */}
      <ScrollRestoration getKey={({ key, pathname }) => (key === "default" ? pathname : key)} />
    </div>
  );
}
