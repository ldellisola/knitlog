import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";

const data = mkdtempSync(join(tmpdir(), "knitlog-"));
let child: ChildProcess | undefined;
afterEach(() => {
  child?.kill("SIGKILL");
  rmSync(data, { recursive: true, force: true });
});

async function start(): Promise<string> {
  child = spawn(process.execPath, ["src/main.ts"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, PORT: "0", KNITLOG_DATA: data, KNITLOG_WEB: join(data, "missing") },
    stdio: ["ignore", "pipe", "inherit"],
  });
  let output = "";
  for await (const chunk of child.stdout!) {
    output += String(chunk);
    const port = /port (\d+)/.exec(output)?.[1];
    if (port) return `http://localhost:${port}`;
  }
  throw new Error("The server did not start");
}

async function stop(): Promise<void> {
  const exit = once(child!, "exit");
  child!.kill("SIGTERM");
  expect(await exit).toEqual([0, null]);
}

/** The status when a body without a stated length is sent. */
function sendChunked(url: string, size: number): Promise<number | undefined> {
  return new Promise((done, fail) => {
    const req = request(url, { method: "PUT", headers: { "Content-Type": "application/json" } }, (res) => {
      res.resume();
      done(res.statusCode);
    });
    req.on("error", fail);
    req.write(`"${"x".repeat(size)}`);
    req.end('"');
  });
}

test("starts, keeps data across a restart and stops on SIGTERM", async () => {
  let url = await start();
  expect(await (await fetch(`${url}/api/health`)).json()).toEqual({ ok: true });
  expect((await fetch(url)).status).toBe(404);
  const body = readFileSync(new URL("../../../examples/fjord-scarf.pattern.json", import.meta.url), "utf8");
  const saved = await fetch(`${url}/api/patterns/fjord-scarf/1`, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
  const stored = await saved.json();
  expect(await sendChunked(`${url}/api/patterns/fjord-scarf/1`, 100)).toBe(422);
  expect(await sendChunked(`${url}/api/patterns/fjord-scarf/1`, 6 * 1024 * 1024)).toBe(413);
  await stop();

  url = await start();
  expect(await (await fetch(`${url}/api/state`)).json()).toMatchObject({ patterns: [stored], projects: [] });
  await stop();
}, 20_000);
