import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

// The canonical schema lives in schema.sql and is applied with:
//   psql "$DATABASE_URL" -f schema.sql
// That file is idempotent (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
// and already contains every column the application needs, so there are no
// out-of-band migrations to run from the dashboard anymore.
export async function GET() {
  return NextResponse.json({
    message: 'Schema is managed by schema.sql. Apply it with: psql "$DATABASE_URL" -f schema.sql',
    migrations: [],
  })
}
