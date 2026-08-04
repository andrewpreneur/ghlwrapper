# Flows — programmatic access (agents & integrations)

Simply SaaS flows can be created and run by code and by AI agents, not just the
visual builder. Two surfaces exist, with identical capabilities:

- **MCP** (Model Context Protocol) — for AI agents: `POST /api/mcp`
- **REST** — for plain integrations: the `/api/flows` routes (session cookie auth)

## The flow definition format

A flow is a JSON document. Steps run top to bottom; `condition` steps branch
into `then`/`else` arrays and rejoin afterwards; `wait` steps park the run
durably (resumed by the cron/ticker).

```jsonc
{
  "trigger": "manual",
  "steps": [
    { "id": "s1", "type": "send_sms",
      "config": { "message": "Hey {{first_name}}, welcome aboard!" } },

    { "id": "s2", "type": "wait",
      "config": { "amount": 1, "unit": "days" } },          // minutes | hours | days

    { "id": "s3", "type": "condition",
      "config": { "check": "has_tag", "tag": "vip" },
      "then": [
        { "id": "s4", "type": "add_tag", "config": { "tags": "vip-welcomed" } }
      ],
      "else": [
        { "id": "s5", "type": "create_task",
          "config": { "title": "Follow up with {{first_name}}", "dueInDays": 3 } }
      ] }
  ]
}
```

### Step types

| Type | Config | Notes |
|---|---|---|
| `send_sms` | `{ message }` | Contact needs a phone number |
| `send_email` | `{ subject, message }` | Contact needs an email |
| `send_instagram` | `{ message }` | Only within 7 days of the contact's last IG message |
| `send_facebook` | `{ message }` | Only within 7 days of the contact's last FB message |
| `send_whatsapp` | `{ message }` | |
| `add_tag` | `{ tags }` | Comma string or array; tags can fire CRM automations |
| `remove_tag` | `{ tags }` | |
| `add_note` | `{ body }` | |
| `create_task` | `{ title, body?, dueInDays? }` | |
| `create_opportunity` | `{ name, pipelineId, pipelineStageId, monetaryValue? }` | Ids from `list_pipelines` |
| `enroll_crm_workflow` | `{ workflowIds: string[] }` | Ids from `list_crm_workflows`; enrolls into each |
| `wait` | `{ amount, unit }` | `minutes` \| `hours` \| `days` |
| `condition` | `{ check, tag?, field?, value? }` + `then`/`else` | See checks below |

### Condition checks

`has_tag`, `no_tag` (use `tag`), `has_email`, `has_phone`,
`field_equals`, `field_contains` (use `field` + `value`; fields:
`first_name`, `last_name`, `email`, `primary_phone`, `address_city`,
`address_state`, `status`).

### Personalization tokens

Usable in any message, subject, note, task title, or opportunity name — filled
from the CRM-synced contact at send time:

`{{first_name}}` `{{last_name}}` `{{full_name}}` `{{email}}` `{{phone}}`
`{{address}}` `{{city}}` `{{state}}` `{{zip}}`

## MCP server

Endpoint: `POST {your-host}/api/mcp` (streamable HTTP transport)
Auth: `Authorization: Bearer <MCP_SECRET>` (set `MCP_SECRET` in `.env.local`;
the endpoint is disabled until it's set).

### Connecting

Claude Code:
```bash
claude mcp add --transport http simply-saas http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $MCP_SECRET"
```

Claude Desktop / other MCP clients (config JSON):
```json
{
  "mcpServers": {
    "simply-saas": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer YOUR_MCP_SECRET" }
    }
  }
}
```

Any MCP SDK works the same way — streamable HTTP transport + that header.

### Tools

| Tool | What it does |
|---|---|
| `describe_flow_schema` | Full definition format + action catalog + example (agents should call this first) |
| `list_flows` / `get_flow` | Browse flows and read definitions |
| `create_flow` | Create a flow (name + optional definition) |
| `update_flow` | Rename, replace definition, set `draft`/`active` |
| `run_flow` | Manual-trigger a flow for contacts (emails or ids, max 100) |
| `get_flow_runs` | Run statuses + per-step logs |
| `search_contacts` | Find contacts (returns ids for `run_flow`) |
| `list_pipelines` | Live CRM pipelines + stage ids |
| `list_crm_workflows` | Live CRM workflow ids for enrollment steps |

Multi-location installs: every tool takes an optional `location` (name or id);
default is the primary location.

### Typical agent session

1. `describe_flow_schema` → learn the format
2. `list_pipelines` / `list_crm_workflows` → collect ids
3. `create_flow` with a full definition → get the flow id
4. `update_flow` `{ status: "active" }`
5. `search_contacts` → `run_flow`
6. `get_flow_runs` → verify each step's log

## REST endpoints (cookie-authenticated)

| Method & path | Purpose |
|---|---|
| `GET /api/flows` | List flows for the active location |
| `POST /api/flows` `{ name }` | Create |
| `GET /api/flows/{id}` | Read (includes definition) |
| `PATCH /api/flows/{id}` `{ name? \| status? \| definition? }` | Update |
| `DELETE /api/flows/{id}` | Delete |
| `POST /api/flows/{id}/run` `{ contactIds: [] }` | Manual trigger |
| `GET /api/flows/{id}/runs` | Runs + logs |
| `POST /api/flows/tick` | Advance due runs (cron; `CRON_SECRET`) |

Definitions are validated on write (unknown step types are rejected); the same
format documented above applies everywhere.
