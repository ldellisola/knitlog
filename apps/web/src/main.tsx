import "@fontsource/josefin-sans/400.css";
import "@fontsource/josefin-sans/600.css";
import "@fontsource-variable/source-serif-4/wght.css";
import "./tokens.css";
import "./ui/base.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { StoreProvider } from "./data/context.tsx";
import { createStore } from "./data/store.ts";
import { routes } from "./routes.tsx";
import { LaunchScreen } from "./ui/LaunchScreen.tsx";
import { returnToPlace } from "./ui/lastPlace.ts";
import { ErrorBoundary, RouteCrash } from "./ui/ErrorBoundary.tsx";

returnToPlace();
const router = createBrowserRouter([{ errorElement: <RouteCrash />, children: routes }]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <StoreProvider store={createStore()}>
        <LaunchScreen />
        <RouterProvider router={router} />
      </StoreProvider>
    </ErrorBoundary>
  </StrictMode>,
);
