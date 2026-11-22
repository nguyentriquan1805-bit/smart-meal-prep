import { spawn } from "node:child_process";
import path from "node:path";
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      stdio: "inherit",
      shell: false,
      cwd: process.cwd(),
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`Command exited ${code}`)),
    );
  });
}
try {
  await run([
    path.resolve("node_modules/tsx/dist/cli.mjs"),
    "scripts/migrate.ts",
  ]);
  await run([path.resolve("node_modules/tsx/dist/cli.mjs"), "scripts/seed.ts"]);
  await run([
    path.resolve("node_modules/next/dist/bin/next"),
    "dev",
    "--hostname",
    "127.0.0.1",
  ]);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
