import { request } from "@playwright/test";
import { Pool } from "pg";
const seedIds = [
  "bo-xao-nam-it-com",
  "bo-xao-nam-standard",
  "bun-bo-hue",
  "ca-sot-ca",
  "dau-hu-nam",
  "ga-gung-it-cay",
  "ga-kho-gung",
  "tom-rau-cu",
];
const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep";
// Existing commerce tests require an explicitly reviewed test catalog. Exercise
// the real staff approval endpoint, and restore the original flags afterwards.
// This is never called by seed/start/demo or by application code.
export async function approvedCatalogFixture() {
  const db = new Pool({ connectionString, max: 1 });
  const rows = (
    await db.query("SELECT * FROM recipes WHERE id=ANY($1::text[])", [seedIds])
  ).rows;
  await db.end();
  const restoreOriginal = async () => {
    const restore = new Pool({ connectionString, max: 1 });
    try {
      for (const recipe of rows)
        await restore.query(
          "UPDATE recipes SET status=$2,reviewed_by=$3,reviewed_at=$4 WHERE id=$1",
          [recipe.id, recipe.status, recipe.reviewed_by, recipe.reviewed_at],
        );
    } finally {
      await restore.end();
    }
  };
  let succeeded = false;
  const client = await request.newContext({ baseURL: "http://127.0.0.1:3000" });
  try {
    const login = await client.post("/api/auth/login", {
      data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
    });
    if (login.status() !== 200) throw new Error("QA kitchen login failed");
    for (const recipe of rows) {
      const response = await client.post("/api/kitchen/recipes", {
        data: {
          ...recipe,
          status: "SELLING",
          review: { quantities: true, instructions: true },
        },
      });
      if (response.status() !== 200)
        throw new Error("QA recipe approval failed: " + recipe.id);
    }
    succeeded = true;
  } finally {
    await client.dispose();
    if (!succeeded) await restoreOriginal();
  }
  return restoreOriginal;
}
