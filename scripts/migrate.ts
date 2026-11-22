import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
import { readFile, readdir } from "node:fs/promises";
loadEnvConfig(process.cwd());
const { pool, transaction } = await import("../src/lib/db");
await pool.query(
  "CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
);
for (const file of (await readdir("db/migrations"))
  .filter((x) => x.endsWith(".sql"))
  .sort()) {
  if (
    (await pool.query("SELECT 1 FROM migrations WHERE name=$1", [file]))
      .rowCount
  )
    continue;
  await transaction(async (db) => {
    await db.query(await readFile(`db/migrations/${file}`, "utf8"));
    await db.query("INSERT INTO migrations(name) VALUES($1)", [file]);
  });
  console.log("Applied", file);
}
await pool.end();
