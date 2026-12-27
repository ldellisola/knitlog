/** The server cannot be reached, or cannot answer right now. Worth trying again. */
export class Offline extends Error {}

/** Syncing cannot work until the user does something. The message says what. */
export class SyncBlocked extends Error {}

export interface Answer {
  ok: boolean;
  status: number;
  body: unknown;
}

const TIMEOUT = 30_000;

/** Resolves only with answers that really come from the knitlog API. */
export async function request(fetch: typeof globalThis.fetch, method: string, path: string, body?: unknown): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: { Accept: "application/json", ...(body !== undefined && { "Content-Type": "application/json" }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    throw new Offline();
  }

  const { status, ok } = response;
  // The API never redirects or refuses access; the login of a reverse proxy does.
  if (response.type === "opaqueredirect" || (status >= 300 && status < 400) || status === 401 || status === 403) throw signIn();
  if (status === 408 || status === 429 || status >= 500) throw new Offline();
  if (status === 204) return { ok, status, body: undefined };
  if (!response.headers.get("Content-Type")?.includes("application/json")) {
    if (ok) throw signIn();
    if (status === 413) return { ok, status, body: { error: "It is too large for the server" } };
    throw new SyncBlocked(`The server gave an unexpected answer (${status}). Check that knitlog is running there.`);
  }
  try {
    return { ok, status, body: await response.json() };
  } catch {
    throw new Offline(); // cut off halfway
  }
}

const signIn = () => new SyncBlocked("Sign in again to sync");
