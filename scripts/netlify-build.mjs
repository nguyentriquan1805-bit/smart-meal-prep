import { spawn } from "node:child_process";
import path from "node:path";
import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const tsxCli = path.resolve("node_modules/tsx/dist/cli.mjs");
const nextCli = path.resolve("node_modules/next/dist/bin/next");

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      stdio: "inherit",
      shell: false,
      cwd: process.cwd(),
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`Command exited with ${code}`)),
    );
  });
}

const databaseUrl =
  process.env.DATABASE_URL ||
  process.env.NETLIFY_DB_URL ||
  process.env.NETLIFY_DATABASE_URL;

if (databaseUrl) {
  console.log("[netlify-build] Applying database migrations...");
  await run([tsxCli, "scripts/migrate.ts"]);

  if (process.env.APOINT_AUTO_SEED !== "false") {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: databaseUrl, max: 1 });
    try {
      const { rows } = await pool.query(
        "SELECT count(*)::integer AS count FROM users",
      );
      if (rows[0]?.count === 0) {
        console.log(
          "[netlify-build] Empty database detected; running initial seed...",
        );
        await run([tsxCli, "scripts/seed.ts"]);
      }
    } finally {
      await pool.end();
    }
  }
} else {
  console.warn(
    "[netlify-build] DATABASE_URL / NETLIFY_DB_URL not set during build; skipping database migrations.",
  );
}

await run([nextCli, "build"]);
