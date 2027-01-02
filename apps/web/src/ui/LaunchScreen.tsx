import { useLayoutEffect } from "react";
import { useSnapshot } from "../data/context.tsx";

/** Takes away the launch screen in index.html once there is something to show. */
export function LaunchScreen() {
  const { ready, sync } = useSnapshot();
  const done = ready || sync.state === "error";
  useLayoutEffect(() => {
    if (done) document.getElementById("launch")?.remove();
  }, [done]);
  return null;
}
