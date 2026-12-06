import { Client, Pool, type PoolClient, type QueryResult } from "pg";

const LOCAL_FALLBACK_URL =
  "postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep";

type CloudflareContext = {
  env?: {
    HYPERDRIVE?: { connectionString?: string };
    DATABASE_URL?: string;
  };
};

function getCloudflareEnv(): CloudflareContext["env"] | undefined {
  const g = globalThis as Record<PropertyKey, unknown>;
  const ctx = g[Symbol.for("__cloudflare-context__")] as
    | CloudflareContext
    | undefined;
  return ctx?.env;
}

export function isCloudflareWorkers(): boolean {
  if (typeof globalThis === "undefined") return false;
  const g = globalThis as Record<PropertyKey, unknown>;
  if (g[Symbol.for("__cloudflare-context__")]) return true;
  if (typeof g.WebSocketPair !== "undefined") return true;
  if (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  ) {
    return true;
  }
  return false;
}

function withNormalizedSslMode(connectionString: string): string {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return connectionString;
  }
  const compat = url.searchParams.getAll("uselibpqcompat").at(-1);
  if (compat === "true") return connectionString;
  const sslMode = url.searchParams.getAll("sslmode").at(-1);
  if (sslMode === "prefer" || sslMode === "require" || sslMode === "verify-ca") {
    url.searchParams.set("sslmode", "verify-full");
    return url.toString();
  }
  return connectionString;
}

export function configuredDatabaseUrl(): string | undefined {
  const cfEnv = getCloudflareEnv();
  const netlifyGlobal = (
    globalThis as { Netlify?: { env?: { get?(key: string): string | undefined } } }
  ).Netlify;
  return (
    cfEnv?.HYPERDRIVE?.connectionString ||
    cfEnv?.DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.NETLIFY_DB_URL ||
    netlifyGlobal?.env?.get?.("NETLIFY_DB_URL") ||
    process.env.NETLIFY_DATABASE_URL ||
    undefined
  );
}

function resolveConnectionString(): string {
  const envUrl = configuredDatabaseUrl();
  if (envUrl) return withNormalizedSslMode(envUrl);

  if (isCloudflareWorkers()) {
    throw new Error(
      "DATABASE_URL chưa được cấu hình trên Cloudflare Workers (cần đặt Secret DATABASE_URL hoặc binding HYPERDRIVE).",
    );
  }
  if (process.env.NETLIFY === "true") {
    throw new Error(
      "DATABASE_URL hoặc NETLIFY_DB_URL chưa được cấu hình trên Netlify.",
    );
  }
  return LOCAL_FALLBACK_URL;
}

export type DB = Pick<PoolClient, "query">;

const globalDb = globalThis as unknown as { mealPool?: Pool };

function getNodePool(): Pool {
  if (!globalDb.mealPool) {
    // Route and page bundles share one pool in Node.js (including local PGlite and serverless Lambdas).
    // Keep connections conservative so Netlify Functions and PGlite don't exhaust Postgres pool slots.
    globalDb.mealPool = new Pool({
      connectionString: resolveConnectionString(),
      max: process.env.NETLIFY === "true" ? 3 : 5,
    });
  }
  return globalDb.mealPool;
}

// Limit concurrent TCP sockets per Workers isolate so Promise.all bursts (e.g.
// kitchenData) never exceed Cloudflare Workers' 6-connection limit or PGlite's pool.
const WORKER_MAX_CONCURRENT = 3;
let activeWorkerClients = 0;
const workerWaitQueue: Array<() => void> = [];

async function acquireWorkerSlot(): Promise<void> {
  if (activeWorkerClients < WORKER_MAX_CONCURRENT) {
    activeWorkerClients++;
    return;
  }
  await new Promise<void>((resolve) => {
    workerWaitQueue.push(() => {
      activeWorkerClients++;
      resolve();
    });
  });
}

function releaseWorkerSlot(): void {
  activeWorkerClients = Math.max(0, activeWorkerClients - 1);
  const next = workerWaitQueue.shift();
  if (next) next();
}

async function connectWorkerClient(): Promise<PoolClient> {
  await acquireWorkerSlot();
  const client = new Client({ connectionString: resolveConnectionString() });
  try {
    await client.connect();
  } catch (err) {
    releaseWorkerSlot();
    throw err;
  }
  let released = false;
  const originalRelease = () => {
    if (released) return;
    released = true;
    releaseWorkerSlot();
    void client.end().catch(() => {});
  };
  return Object.assign(client, { release: originalRelease }) as unknown as PoolClient;
}

export const pool: Pool = {
  async query(text: unknown, params?: unknown[]): Promise<QueryResult> {
    if (!isCloudflareWorkers()) {
      return getNodePool().query(text as string, params);
    }
    // Cloudflare Workers forbids sharing TCP sockets across requests in an isolate.
    // Open a short-lived Client per query (backed by Hyperdrive or cloud pooler).
    await acquireWorkerSlot();
    const client = new Client({ connectionString: resolveConnectionString() });
    try {
      await client.connect();
      return await client.query(text as string, params);
    } finally {
      releaseWorkerSlot();
      await client.end().catch(() => {});
    }
  },
  async connect(): Promise<PoolClient> {
    if (!isCloudflareWorkers()) {
      return getNodePool().connect();
    }
    return connectWorkerClient();
  },
  async end(): Promise<void> {
    if (globalDb.mealPool) {
      await globalDb.mealPool.end();
      globalDb.mealPool = undefined;
    }
  },
} as unknown as Pool;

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
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
