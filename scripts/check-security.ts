/**
 * CI security gate for the Render migration.
 *
 * Run with:  npm run check:security
 *            (npx ts-node --skip-project scripts/check-security.ts)
 *
 * Fails (exit 1) if ANY of the following are true:
 *   1. A client component ('use client') imports @/lib/db or @/lib/auth.
 *   2. RLS is disabled on any PHI table (requires DATABASE_URL).
 *   3. A hardcoded secret pattern is found anywhere under src/.
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const SRC = path.join(ROOT, 'src')

const failures: string[] = []
const warnings: string[] = []

// ---------- helpers ----------
function walk(dir: string, exts: string[]): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue
      out.push(...walk(full, exts))
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      out.push(full)
    }
  }
  return out
}

function isClientComponent(src: string): boolean {
  // 'use client' must be the first non-empty, non-comment statement.
  const head = src.replace(/^﻿/, '').trimStart().slice(0, 64)
  return /^['"]use client['"]/.test(head)
}

// ---------- Check 1: client components must not import db/auth ----------
function checkClientImports() {
  const files = [
    ...walk(path.join(SRC, 'app'), ['.tsx', '.ts', '.jsx', '.js']),
    ...walk(path.join(SRC, 'components'), ['.tsx', '.ts', '.jsx', '.js']),
  ]
  const importRe = /from\s+['"]@\/lib\/(db|auth)(\/[^'"]*)?['"]|require\(\s*['"]@\/lib\/(db|auth)/

  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8')
    if (!isClientComponent(src)) continue
    if (importRe.test(src)) {
      failures.push(`[client-import] ${path.relative(ROOT, file)} is a client component but imports @/lib/db or @/lib/auth`)
    }
  }
}

// ---------- Check 2: RLS enabled on PHI tables ----------
async function checkRls() {
  const url = process.env.DATABASE_URL
  if (!url) {
    warnings.push('[rls] DATABASE_URL not set — skipping RLS check')
    return
  }
  const PHI_TABLES = ['patients', 'patient_medical_history', 'treatment_notes', 'photos']
  let Client: typeof import('pg').Client
  try {
    Client = require('pg').Client
  } catch {
    failures.push('[rls] pg module not installed — run npm install')
    return
  }
  const client = new Client({
    connectionString: url,
    ssl: /localhost|127\.0\.0\.1|-internal|\.internal/.test(url) ? undefined : { rejectUnauthorized: false },
  })
  try {
    await client.connect()
    for (const table of PHI_TABLES) {
      const res = await client.query(
        'SELECT relrowsecurity FROM pg_class WHERE relname = $1',
        [table]
      )
      if (res.rows.length === 0) {
        failures.push(`[rls] table "${table}" not found in database`)
      } else if (res.rows[0].relrowsecurity !== true) {
        failures.push(`[rls] RLS is DISABLED on PHI table "${table}"`)
      }
    }
  } catch (err) {
    failures.push(`[rls] could not verify RLS: ${(err as Error).message}`)
  } finally {
    await client.end().catch(() => {})
  }
}

// ---------- Check 3: no hardcoded secrets under src/ ----------
function checkHardcodedSecrets() {
  const patterns: { name: string; re: RegExp }[] = [
    { name: 'DATABASE_URL assignment', re: /DATABASE_URL\s*=\s*['"][^'"]+['"]/i },
    { name: 'postgres connection string', re: /postgres(ql)?:\/\/[^\s'"]+/i },
    { name: 'jwt_secret assignment', re: /jwt_secret\s*=\s*['"][^'"]+['"]/i },
  ]
  const files = walk(SRC, ['.ts', '.tsx', '.js', '.jsx'])
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8')
    for (const { name, re } of patterns) {
      const m = src.match(re)
      if (m) {
        failures.push(`[secret] ${path.relative(ROOT, file)} contains a hardcoded secret (${name}): ${m[0].slice(0, 40)}…`)
      }
    }
  }
}

async function main() {
  checkClientImports()
  checkHardcodedSecrets()
  await checkRls()

  for (const w of warnings) console.warn('WARN ', w)

  if (failures.length > 0) {
    console.error('\nSECURITY CHECK FAILED:\n')
    for (const f of failures) console.error('  ✗ ' + f)
    console.error(`\n${failures.length} issue(s) found.\n`)
    process.exit(1)
  }

  console.log('Security check passed ✓ (client isolation, RLS, no hardcoded secrets)')
  process.exit(0)
}

main().catch((err) => {
  console.error('check-security crashed:', err)
  process.exit(1)
})
