import 'server-only'
import { Pool, types, type PoolClient, type QueryResult, type QueryResultRow } from 'pg'

// ============================================================
// PostgreSQL connection pool (Render-hosted Postgres)
//
// Reads DATABASE_URL from process.env ONLY — never hardcoded.
// This module is server-only; importing it from a client
// component will throw at build time (see 'server-only' above).
// ============================================================

// Return date/time columns as STRINGS (not JS Date objects), matching the
// shape the app was written against under Supabase. Without this, pg hands
// back Date objects and string helpers like parseISO(dob) throw
// "a.split is not a function". 1082=date, 1114=timestamp, 1184=timestamptz.
types.setTypeParser(1082, (v) => v)                                   // date → 'YYYY-MM-DD'
types.setTypeParser(1184, (v) => (v ? new Date(v).toISOString() : v)) // timestamptz → ISO
types.setTypeParser(1114, (v) => (v ? new Date(v + 'Z').toISOString() : v)) // timestamp (assume UTC) → ISO
// NUMERIC/DECIMAL (1700) defaults to a string in pg; the app expects JS numbers
// (e.g. cost_per_unit.toFixed(2)) as Supabase returned. Parse to float.
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)))

const connectionString = process.env.DATABASE_URL

if (!connectionString && process.env.NODE_ENV !== 'test') {
  // Defer the hard failure to first query so that build-time analysis
  // (which may not have env vars) does not crash, but runtime use does.
  console.warn('[db] DATABASE_URL is not set — queries will fail until it is configured.')
}

// Render external connection strings require SSL. Internal ones generally do
// not, but enabling SSL with rejectUnauthorized:false is safe for both.
function sslConfig() {
  if (!connectionString) return undefined
  // Internal Render hostnames end in `-internal` / use the private network and
  // typically do not need SSL. We only force SSL when the URL looks external.
  const needsSsl =
    /sslmode=require/.test(connectionString) ||
    (!/localhost|127\.0\.0\.1|-internal|\.internal/.test(connectionString) &&
      process.env.PGSSL !== 'disable')
  return needsSsl ? { rejectUnauthorized: false } : undefined
}

// Reuse a single pool across hot-reloads in dev and across lambda invocations.
const globalForPg = globalThis as unknown as { __ssPgPool?: Pool }

export const pool: Pool =
  globalForPg.__ssPgPool ??
  new Pool({
    connectionString,
    ssl: sslConfig(),
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPg.__ssPgPool = pool
}

/**
 * Run a parameterized query against the pool.
 * Always use $1, $2, ... placeholders — never string-interpolate user input.
 */
// Default row type is `any` (standard pg pattern): server components that read
// with `SELECT *` and hand rows straight to typed props stay ergonomic, while
// callers that pass an explicit `query<{ id: string }>(...)` keep full safety.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function query<T extends QueryResultRow = any>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params as never[] | undefined)
}

/**
 * Acquire a dedicated client for a transaction. Caller MUST release().
 *
 *   const client = await getClient()
 *   try {
 *     await client.query('BEGIN')
 *     ...
 *     await client.query('COMMIT')
 *   } catch (e) {
 *     await client.query('ROLLBACK')
 *     throw e
 *   } finally {
 *     client.release()
 *   }
 */
export async function getClient(): Promise<PoolClient> {
  return pool.connect()
}
