# Simply SaaS — Feature Reference

Simply SaaS is a self-hosted front end for a GoHighLevel sub-account. It gives your team a clean, fast, modern dashboard for the CRM data that matters — contacts, conversations, appointments, deals, payments, products, and automations — without ever exposing the CRM itself. All CRM access happens server-side through an encrypted, per-location Private Integration Token.

Every feature below was tested end-to-end against a live demo CRM account.

---

## Connection & multi-location

- **Per-location CRM connection** — each location connects its own sub-account with a Private Integration Token (PIT) + Location ID under **Settings → CRM Integration**. Connections are validated against the live API before saving.
- **Encrypted credential storage** — tokens are encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`) and never sent to the browser. All CRM calls go through server routes.
- **Multiple locations, one install** — locations are workspaces. Super admins get a location switcher and a Director view (multi-location dashboard, location management, cross-location team admin). Regular users are scoped to their home location.
- **Agency-level APIs are not used** — everything works with sub-account-level PITs only.

## Data sync

- **Automatic background sync** — navigating the app triggers a throttled sync: contacts + appointments every 60 s, payments every 10 min, subscriptions every 24 h. Manual "Sync now" is available on Payments.
- **Contact sync** — full cursor-paginated import (652 contacts synced in testing), dedupe by CRM id and email, and safe archiving: contacts are only archived locally when the app *knows* it reached the end of the CRM list and re-verifies each removal individually.
- **Webhook receiver** — `POST /api/ghl/webhook` ingests CRM events (e.g. appointment created) and resolves the destination location from the event's Location ID.
- **Local cache in Postgres** — appointments, invoices, orders, transactions, and subscriptions are cached per-location for fast lists, search, and reporting.

## Dashboard

- Greeting + date, four stat tiles: **Active Contacts**, **Today's Appointments**, **Revenue (30d)**, **New Contacts (7d)**.
- **Today's Schedule** with real contact names and appointment titles.
- **Recent Contacts** feed.
- Quick actions: New Contact, Calendar, CRM Settings.
- First-run guided tour + video walkthrough.

## Contacts

- Paginated, searchable contact table (name/email/phone search, Active/Inactive filter, page sizes 20/50/100).
- **Advanced filter builder** (field / operator / value conditions) with **saved Contact Lists** per user and location.
- **Contact detail page** — editable details (inline editing per field), recent appointments, recent payments, CRM deep links, and a Chat link straight into the CRM conversation.
- **New Contact** modal — creates the contact locally *and* upserts it into the CRM (phone numbers normalized to E.164 automatically).
- Quick-edit from the table; soft-delete archives locally (the CRM remains the source of truth — a contact still in the CRM will re-sync).

## Conversations

- **Two-pane inbox** of every CRM conversation (SMS, email, social) with search, unread badges, and relative timestamps.
- **Thread view** — inbound/outbound bubbles, platform chips (SMS, Email, Instagram, Facebook, WhatsApp, Live Chat), auto-scroll, and 15-second live polling of the open thread.
- **Platform-aware composer** — send on the channels the contact actually has: SMS/Email always when a phone/email exists, and Instagram, Facebook, or WhatsApp only when the thread came from that platform. Instagram/Facebook show a messaging-window warning when the contact's last message is older than 7 days, and the CRM's real error is surfaced if a send is rejected.
- **In-app chat everywhere** — every chat icon (contact rows, contact detail) opens the conversation inside Simply SaaS; if no conversation exists yet, a New Conversation pane lets you start one on any available channel. External CRM chat links are gone.
- Mobile: list ↔ thread navigation with a back button.

## Calendar & appointments

- Day / Week / Month calendar of synced appointments with team-member filter and quick views.
- **Book Appointment** — pick a contact, calendar, and a live **free slot** fetched from the CRM; the booking is created in the CRM and cached locally in one step.
- **Check-in / no-show / reassign** — status changes sync two-way back to the CRM.
- Cancelled appointments are hidden automatically.
- Today's stats sidebar (appointments, checked-in).

## Opportunities

- **Kanban board per pipeline** — columns are the pipeline's stages with per-stage counts and value totals; header shows pipeline value and a pipeline switcher.
- **Drag & drop** cards between stages — optimistic, with automatic revert if the CRM rejects the move.
- **Mark Won / Lost / Reopen / Delete** from the card menu; won/lost accent colors.
- **New Opportunity** modal — name, stage, value, and a required CRM-linked contact (searched live).

## Payments

- Tabs for **Orders, Invoices, Payments (transactions), Subscriptions, Coupons** with totals (paid / pending / overdue), date-range presets, status filter, and name search.
- **New Invoice** — contact picker, line-item editor with live total, issue/due dates, then **Create** or **Create & Send** (email/SMS/both). Send automatically retries with a location user id when the CRM requires one.
- Coupon management (create/update/delete) against the live CRM.

## Products

- Product catalog synced from the CRM — searchable card grid with type badges.
- Create / edit / delete products (DIGITAL, PHYSICAL, SERVICE); detail drawer lazily loads the product's **prices**.

## Automation

- **Flows — a native visual workflow builder.** Build your own automations directly on the CRM API, no CRM-side workflow needed. A GHL-style canvas: Manual Trigger at the top, "+" buttons insert steps anywhere, click a step to configure it in a side panel, and everything autosaves as you edit.
  - **A real canvas:** pan with middle-mouse, two-finger trackpad scroll, or by dragging empty space; zoom with pinch or ctrl+scroll (anchored at the cursor) plus a −/100%/+/Fit control cluster; touch pan & pinch on mobile.
  - **Drag & drop:** pick up any step by its grip and drop it on any connector — reorder the chain or move steps between If/Else branches; invalid drops (a condition into its own branch) are rejected.
  - **Native controls:** custom monochrome dropdowns everywhere (searchable when long), a multi-select for enrolling in several CRM workflows at once, and an **Insert value** menu on every message field that drops personalization tokens (name, first/last, email, phone, address, city, state) at the cursor — filled from the CRM-synced contact at send time.
  - **Actions:** Send SMS / Email / Instagram DM / Facebook message / WhatsApp, Add/Remove tags, Add note, Create task, Create opportunity (pipeline + stage + value), and Enroll in CRM workflow (bridge to CRM-side automations).
  - **Logic:** **Wait** (minutes / hours / days) and **If / Else** branches (has tag, doesn't have tag, has email, has phone, field equals…, field contains…) rendered as side-by-side Yes/No columns that rejoin the chain.
  - **Personalization:** message and note bodies support `{{first_name}}`, `{{last_name}}`, `{{full_name}}`, `{{email}}`, `{{phone}}`.
  - **Manual trigger:** hit Run, pick contacts (searchable multi-select, CRM-linked only, up to 100), and the flow starts immediately.
  - **Durable runs:** executions live in Postgres and survive restarts — a Wait parks the run and a background ticker resumes it when due. Contacts already mid-flow are skipped on re-run.
  - **Run history:** per-flow Runs panel with live status (running + time to next step, completed, failed with the real error) and a step-by-step log for every contact.
- **Workflows tab** — every CRM workflow with published/draft status; **Add contact** enrolls any CRM-linked contact into a workflow (the canonical way to fire CRM automations from outside).
- **Forms tab** — form list plus a paginated, searchable **submissions** browser with expandable rows showing every submitted field.

## Agent access (MCP)

- A built-in **MCP server** (`/api/mcp`, Bearer `MCP_SECRET`) lets external AI agents build and run flows and read CRM data: `describe_flow_schema`, flow CRUD, `run_flow` by email or id, run logs, contact search, and live pipeline/workflow ids. Connection guide + the full flow-definition code reference: `docs/FLOWS_API.md`.

## Reports

- Date-range reporting (custom range + 7/30/90-day presets): visits by month (booked vs attended), revenue by month, new contacts by month, and appointments by calendar.
- Summary tiles and one-click **CSV export** of all datasets.
- Admin-only; scoped to the active location.

## Users, auth & security

- **JWT auth** — argon2 password hashing, 15-minute access tokens + 7-day rotating refresh tokens (stored hashed), httpOnly cookies.
- **Optional TOTP two-factor** for Admin/Provider roles (`REQUIRE_MFA` switch).
- **Role-based access** (Admin / Provider / Staff) enforced server-side on every route; per-role navigation.
- Team management: invite users (single + CSV bulk), roles, per-location assignment, password resets, deactivation. Optional CRM invite workflow via `GHL_BULK_INVITE_WEBHOOK_URL`.
- Audit log of sensitive actions.
- **Partner API** — API-key-protected server-to-server endpoints for provisioning locations, users, and CRM connections.

## Feature switches

- **Per-location feature toggles** — turn Conversations, Opportunities, Calendar, Payments, Products, Automation, or Reports on/off for each location, from that location's Settings or from the Agency view (Locations → Features). Disabled modules disappear from navigation and their URLs redirect.

## Design & UX

- Clean, modern monochrome UI: whites and blacks with a deal-green accent, elevated buttons with soft shadows and hover lift, consistent card/radius system, Lucide SVG icons throughout.
- **Framer Motion** (`motion`) animations — an animated navigation pill that springs between items, staggered list entrances, modal pop-ins, kanban card motion — plus global page transitions, shimmer skeletons, and press feedback. `prefers-reduced-motion` respected.
- **Movable navigation** — dock the nav to the left, top, right, or bottom of the screen on desktop (the preference is remembered per browser).
- **Animated login** — the "Simply SaaS" wordmark reveals with a gradient sweep and the sign-in button carries an animated shine border.
- Multi-location admins work in **Agency View** (rename of the old director view) with per-location switching.
- Fully responsive: off-canvas drawer nav on mobile, stacked panes, horizontally scrolling kanban, and adaptive tables.
- The CRM is always called "CRM" in the UI — never a vendor name.

---

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS · Radix UI · Framer Motion · PostgreSQL (`pg`, raw SQL) · Axios · argon2 / JWT / otplib

## Endpoint coverage (verified live)

Contacts (get/list/search/upsert/update/tags) · Calendars, events, free slots, appointment create/update · Conversations (search/messages/send) · Opportunities (pipelines/search/create/update/status/delete) · Products (+prices, CRUD) · Invoices (list/create/send/record-payment) · Orders · Transactions · Subscriptions · Coupons (CRUD) · Workflows (list/enroll/remove) · Forms (+submissions) · Users · Location profile

## Known demo-account limitations

- Invoice **email** sending requires the CRM location to have an email provider configured; **SMS** sending requires a phone number on the invoice contact. The app surfaces the CRM's real error in both cases.
- Conversation email sends are rejected by the CRM for contacts with invalid/fake email addresses.
