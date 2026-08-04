# Simply SaaS

A clean, modern front end for your CRM. Simply SaaS wraps a GoHighLevel sub-account with a self-hosted dashboard: contacts, conversations, calendar, opportunities, payments, products, automation, and reports — all synced live through the CRM API.

## Stack

- **Next.js 16** (App Router, Turbopack) + React 19 + TypeScript
- **Tailwind CSS** + Radix UI + Framer Motion (`motion`)
- **PostgreSQL** (raw SQL via `pg`) — local cache + auth + per-location settings
- **JWT auth** (argon2 passwords, refresh tokens, optional TOTP 2FA)

## Getting started

1. Create a Postgres database and apply the schema:
   ```bash
   createdb simply_saas
   psql -d simply_saas -f schema.sql
   ```
2. Configure `.env.local`:
   ```
   DATABASE_URL=postgresql://localhost:5432/simply_saas
   ENCRYPTION_KEY=<64-char hex>        # openssl rand -hex 32
   JWT_SECRET=<64-char hex>            # openssl rand -hex 32
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   GHL_API_BASE_URL=https://services.leadconnectorhq.com
   REQUIRE_MFA=false                   # optional, for local dev
   ```
3. Install and run:
   ```bash
   npm install
   npm run dev
   ```
4. Log in, then connect your CRM under **Settings → CRM Integration** with a
   Private Integration Token (PIT) and Location ID from your sub-account.

Connections are per-location: each location stores its own encrypted PIT, so one
install can serve multiple sub-accounts side by side.

See `FEATURES.md` for the full feature reference.
