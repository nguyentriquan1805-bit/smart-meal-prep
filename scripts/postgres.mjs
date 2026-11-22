import EmbeddedPostgres from "embedded-postgres";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
const databaseDir = path.resolve(".local/postgres");
mkdirSync(path.dirname(databaseDir), { recursive: true });
const db = new EmbeddedPostgres({
  databaseDir,
  user: "mealprep",
  password: "mealprep_local",
  port: 54329,
  persistent: true,
  initdbFlags: ["--encoding=UTF8"],
});
if (!existsSync(path.join(databaseDir, "PG_VERSION"))) await db.initialise();
await db.start();
const client = db.getPgClient();
await client.connect();
const found = await client.query(
  "SELECT 1 FROM pg_database WHERE datname='mealprep'",
);
if (!found.rowCount)
  await client.query(
    "CREATE DATABASE mealprep ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'",
  );
await client.end();
console.log("PostgreSQL local ready: 127.0.0.1:54329 (Ctrl+C to stop).");
let stopped = false;
const stop = async () => {
  if (stopped) return;
  stopped = true;
  await db.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 60_000);
