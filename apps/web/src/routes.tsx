// Screens and who owns them:
//   /                          projects, the home screen      screens/Projects.tsx
//   /patterns                  library and import             screens/Patterns.tsx
//   /patterns/:id              read a pattern in any size     screens/PatternView.tsx
//   /projects/new?pattern=:id  choose size and materials      screens/ProjectForm.tsx
//   /projects/:id/edit         size, materials, adjustments   screens/ProjectForm.tsx
//   /projects/:id              follow the pattern             knit/Knit.tsx
import type { RouteObject } from "react-router";
import Shell from "./ui/Shell.tsx";
import Knit from "./knit/Knit.tsx";
import Patterns from "./screens/Patterns.tsx";
import PatternView from "./screens/PatternView.tsx";
import ProjectForm from "./screens/ProjectForm.tsx";
import Projects from "./screens/Projects.tsx";

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      { path: "/", element: <Projects /> },
      { path: "/patterns", element: <Patterns /> },
      { path: "/patterns/:id", element: <PatternView /> },
      { path: "/projects/new", element: <ProjectForm /> },
      { path: "/projects/:id/edit", element: <ProjectForm /> },
      { path: "/projects/:id", element: <Knit /> },
      { path: "*", element: <Projects /> },
    ],
  },
];
