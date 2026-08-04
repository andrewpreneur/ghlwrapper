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

## Using Supabase as the database (plug and play)

Don't want to run Postgres yourself? Supabase gives you a hosted Postgres that
works out of the box — the app talks plain SQL, no Supabase SDK needed.

1. Create a free project at [supabase.com](https://supabase.com) (pick a strong
   database password — you'll need it in step 3).
2. Apply the schema. In the Supabase dashboard open **SQL Editor**, paste the
   contents of `schema.sql`, and run it. (Or from your terminal:
   `psql "<connection-string>" -f schema.sql`.)
3. Grab the connection string: **Project Settings → Database → Connection
   string → URI**. Use the **Session pooler** string (port `5432`). It looks
   like:
   ```
   postgresql://postgres.abcdefghijkl:YOUR-PASSWORD@aws-0-us-east-1.pooler.supabase.com:5432/postgres
   ```
4. Point the app at it in `.env.local`:
   ```
   DATABASE_URL=postgresql://postgres.abcdefghijkl:YOUR-PASSWORD@aws-0-us-east-1.pooler.supabase.com:5432/postgres
   ```
   SSL is handled automatically for non-local hosts — no extra flags needed.
5. Restart the app (`npm run dev`). That's it — auth, sync cache, settings, and
   flows all live in your Supabase project now.

Notes:
- Prefer the **session** pooler (port 5432) over the transaction pooler
  (port 6543) — the flow engine uses row-locking transactions.
- To check it's wired up: log in and watch **Table Editor → contacts** fill up
  after your first CRM sync.
- Keep `ENCRYPTION_KEY` safe — CRM tokens in the `integrations_config` table
  are encrypted with it, so a leaked database alone never exposes tokens.

## Flow engine cron (required for Wait steps)

Flows with **Wait** steps park themselves in the database and are resumed by
`POST /api/flows/tick`. While someone has the app open in a browser, an
in-app ticker calls this every 30 seconds — but for waits to resume with
nobody logged in you need a cron hitting the endpoint:

1. Set a secret in `.env.local`:
   ```
   CRON_SECRET=<64-char hex>   # openssl rand -hex 24
   ```
2. Schedule a request every minute (any scheduler works — crontab, Render/
   Vercel cron, cron-job.org; GET or POST both accepted):
   ```
   * * * * * curl -s -m 20 -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/flows/tick
   ```

Without `CRON_SECRET` set, the endpoint only accepts logged-in sessions.

## Agent access — MCP server

Simply SaaS ships an MCP (Model Context Protocol) server so AI agents can
build and run automation flows and read CRM data from outside the app —
Claude Code, Claude Desktop, or any MCP-capable system.

1. Enable it with a secret in `.env.local`:
   ```
   MCP_SECRET=<64-char hex>   # openssl rand -hex 24
   ```
2. Connect a client to `POST {your-host}/api/mcp` (streamable HTTP) with the
   header `Authorization: Bearer $MCP_SECRET`. For Claude Code:
   ```bash
   claude mcp add --transport http simply-saas http://localhost:3000/api/mcp \
     --header "Authorization: Bearer $MCP_SECRET"
   ```
3. Tools exposed: `describe_flow_schema`, `list_flows`, `get_flow`,
   `create_flow`, `update_flow`, `run_flow`, `get_flow_runs`,
   `search_contacts`, `list_pipelines`, `list_crm_workflows`. Agents should
   call `describe_flow_schema` first — it returns the full flow-definition
   format with an example.

Full connection details, the flow definition JSON reference, and the REST
equivalents live in [`docs/FLOWS_API.md`](docs/FLOWS_API.md).

See `FEATURES.md` for the full feature reference.
