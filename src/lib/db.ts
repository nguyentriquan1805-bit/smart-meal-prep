import { Pool, type PoolClient } from "pg";
const globalDb = globalThis as unknown as { mealPool?: Pool };
export const pool =
  globalDb.mealPool ??
  new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      "postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep",
    max: 5,
  });
// Route and page bundles share one pool, including production. The local
// PGlite socket has ten connections total; leave room for migrations and QA.
globalDb.mealPool = pool;
export type DB = Pick<PoolClient, "query">;
export async function transaction<T>(
  fn: (db: PoolClient) => Promise<T>,
): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
