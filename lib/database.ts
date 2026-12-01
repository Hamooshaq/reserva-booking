import { mkdirSync } from "node:fs";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
export interface Sql {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}
let engine: PGlite | Pool | undefined;
let chain: Promise<unknown> = Promise.resolve();
export function database(): Sql {
  if (process.env.DATABASE_DISABLED === "1")
    throw Error("DATABASE_UNAVAILABLE");
  if (!engine) {
    if (process.env.DATABASE_URL) {
      engine = new Pool({
        connectionString: process.env.DATABASE_URL,
        max: 3,
        connectionTimeoutMillis: 7000,
        statement_timeout: 10000,
      });
    } else {
      if (process.env.VERCEL) throw Error("DATABASE_UNAVAILABLE");
      const path = process.env.LOCAL_DATABASE_PATH || "./data/postgres";
      mkdirSync(path, { recursive: true });
      engine = new PGlite(path);
    }
  }
  return engine as Sql;
}
export async function transaction<T>(fn: (db: Sql) => Promise<T>): Promise<T> {
  const db = database();
  if (engine instanceof Pool) {
    const c = await engine.connect();
    try {
      await c.query("BEGIN");
      const result = await fn(c as Sql);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  const run = chain.then(async () => {
    await db.query("BEGIN");
    try {
      const result = await fn(db);
      await db.query("COMMIT");
      return result;
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    }
  });
  chain = run.catch(() => {});
  return run;
}
export async function closeDatabase() {
  if (engine instanceof Pool) await engine.end();
  else if (engine) await engine.close();
  engine = undefined;
}
