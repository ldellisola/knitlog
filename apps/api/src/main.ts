import { mkdirSync } from "node:fs";
import type { Server } from "node:http";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { openDatabase } from "./db.ts";

const port = Number(process.env.PORT || 3000);
const dataFolder = resolve(process.env.KNITLOG_DATA || "data");
const webRoot = resolve(process.env.KNITLOG_WEB || fileURLToPath(new URL("../../web/dist", import.meta.url)));

mkdirSync(dataFolder, { recursive: true });
const db = openDatabase(join(dataFolder, "knitlog.db"));
const server = serve({ fetch: createApp(db, webRoot).fetch, port }, (address) => {
  console.log(`Listening on port ${address.port}, data in ${dataFolder}`);
}) as Server;

function stop() {
  server.close(() => db.$client.close());
  // Requests take milliseconds; anything still open after this is a stuck connection.
  setTimeout(() => server.closeAllConnections(), 3000).unref();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
