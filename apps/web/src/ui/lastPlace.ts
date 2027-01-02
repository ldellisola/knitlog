// Phones close apps in the background and start them again at the home screen. This brings back the page you were on.
const KEY = "knitlog:last-place";

/** Forms are left out: what was typed in them is gone, so coming back to one helps nobody. */
const isForm = (path: string) => /^\/projects\/(new|[^/]+\/edit)([?]|$)/.test(path);

export function rememberPlace(path: string): void {
  if (!isForm(path)) localStorage.setItem(KEY, path);
}

/** After a crash, the next start must not go back to the page that crashed. */
export const forgetPlace = (): void => localStorage.removeItem(KEY);

const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** Call before the router starts. The home page stays behind it, so that swiping back works. */
export function returnToPlace(): void {
  const place = localStorage.getItem(KEY);
  if (place && place !== "/" && location.pathname === "/" && isInstalled()) history.pushState(null, "", place);
}
