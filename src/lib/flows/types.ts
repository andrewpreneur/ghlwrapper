// ============================================================
// Flow builder — shared types. PURE types/constants only: this file is
// imported by both server code (engine) and client components (builder).
// ============================================================

export type FlowActionType =
  | 'send_sms'
  | 'send_email'
  | 'send_instagram'
  | 'send_facebook'
  | 'send_whatsapp'
  | 'add_tag'
  | 'remove_tag'
  | 'add_note'
  | 'create_task'
  | 'create_opportunity'
  | 'enroll_crm_workflow'
  | 'wait'
  | 'condition'

export interface FlowStep {
  id: string
  type: FlowActionType
  config: Record<string, unknown>
  /** condition branches */
  then?: FlowStep[]
  else?: FlowStep[]
}

export interface FlowDefinition {
  trigger: 'manual'
  steps: FlowStep[]
}

export interface FlowRow {
  id: string
  clinic_id: string | null
  name: string
  status: 'draft' | 'active'
  definition: FlowDefinition
  created_at: string
  updated_at: string
}

/** A path into the definition tree: numbers index step arrays, 'then'/'else' descend into condition branches. */
export type FlowPath = (number | 'then' | 'else')[]

export const WAIT_UNITS = ['minutes', 'hours', 'days'] as const
export type WaitUnit = (typeof WAIT_UNITS)[number]

export const CONDITION_CHECKS = [
  { value: 'has_tag', label: 'Contact has tag' },
  { value: 'no_tag', label: 'Contact does not have tag' },
  { value: 'has_email', label: 'Contact has an email' },
  { value: 'has_phone', label: 'Contact has a phone number' },
  { value: 'field_equals', label: 'Contact field equals…' },
  { value: 'field_contains', label: 'Contact field contains…' },
] as const

// Contact fields usable in field_equals / field_contains conditions.
export const CONDITION_FIELDS = [
  { value: 'first_name', label: 'First name' },
  { value: 'last_name', label: 'Last name' },
  { value: 'email', label: 'Email' },
  { value: 'primary_phone', label: 'Phone' },
  { value: 'address_city', label: 'City' },
  { value: 'address_state', label: 'State' },
  { value: 'status', label: 'Status' },
] as const

// Personalization tokens offered by the "Insert value" dropdown. Values are
// resolved at send time from the CRM-synced contact record.
export const CUSTOM_VALUE_TOKENS = [
  { token: '{{full_name}}', label: 'Full name' },
  { token: '{{first_name}}', label: 'First name' },
  { token: '{{last_name}}', label: 'Last name' },
  { token: '{{email}}', label: 'Email' },
  { token: '{{phone}}', label: 'Phone number' },
  { token: '{{address}}', label: 'Address (street, city, state, zip)' },
  { token: '{{city}}', label: 'City' },
  { token: '{{state}}', label: 'State' },
] as const
export type ConditionCheck = (typeof CONDITION_CHECKS)[number]['value']

// Metadata used by the builder palette AND validated by the engine.
export interface ActionMeta {
  type: FlowActionType
  label: string
  desc: string
  /** config fields rendered by the builder */
  fields: { key: string; label: string; kind: 'text' | 'textarea' | 'number' | 'select' | 'tags'; placeholder?: string; options?: { value: string; label: string }[] }[]
}

export const PERSONALIZATION_HINT =
  'Personalize with {{first_name}}, {{last_name}}, {{full_name}}, {{email}}, {{phone}}'

export const ACTION_META: ActionMeta[] = [
  {
    type: 'send_sms', label: 'Send SMS', desc: 'Text the contact (needs a phone number).',
    fields: [{ key: 'message', label: 'Message', kind: 'textarea', placeholder: 'Hi {{first_name}}!' }],
  },
  {
    type: 'send_email', label: 'Send Email', desc: 'Email the contact (needs an email address).',
    fields: [
      { key: 'subject', label: 'Subject', kind: 'text', placeholder: 'Quick hello' },
      { key: 'message', label: 'Message', kind: 'textarea', placeholder: 'Hi {{first_name}},' },
    ],
  },
  {
    type: 'send_instagram', label: 'Send Instagram DM', desc: 'Reply on Instagram — only works within 7 days of their last message.',
    fields: [{ key: 'message', label: 'Message', kind: 'textarea' }],
  },
  {
    type: 'send_facebook', label: 'Send Facebook Message', desc: 'Reply on Messenger — only works within 7 days of their last message.',
    fields: [{ key: 'message', label: 'Message', kind: 'textarea' }],
  },
  {
    type: 'send_whatsapp', label: 'Send WhatsApp', desc: 'Message the contact on WhatsApp.',
    fields: [{ key: 'message', label: 'Message', kind: 'textarea' }],
  },
  {
    type: 'add_tag', label: 'Add Tag', desc: 'Tag the contact in the CRM (tags can fire CRM automations).',
    fields: [{ key: 'tags', label: 'Tags (comma-separated)', kind: 'tags', placeholder: 'vip, follow-up' }],
  },
  {
    type: 'remove_tag', label: 'Remove Tag', desc: 'Remove tags from the contact in the CRM.',
    fields: [{ key: 'tags', label: 'Tags (comma-separated)', kind: 'tags' }],
  },
  {
    type: 'add_note', label: 'Add Note', desc: 'Attach a note to the contact in the CRM.',
    fields: [{ key: 'body', label: 'Note', kind: 'textarea' }],
  },
  {
    type: 'create_task', label: 'Create Task', desc: 'Create a follow-up task on the contact.',
    fields: [
      { key: 'title', label: 'Task title', kind: 'text', placeholder: 'Follow up with {{first_name}}' },
      { key: 'body', label: 'Details', kind: 'textarea' },
      { key: 'dueInDays', label: 'Due in (days)', kind: 'number', placeholder: '3' },
    ],
  },
  {
    type: 'create_opportunity', label: 'Create Opportunity', desc: 'Open a deal for the contact in a pipeline.',
    fields: [
      { key: 'name', label: 'Opportunity name', kind: 'text', placeholder: '{{full_name}} — new deal' },
      { key: 'pipelineId', label: 'Pipeline', kind: 'select' },
      { key: 'pipelineStageId', label: 'Stage', kind: 'select' },
      { key: 'monetaryValue', label: 'Value ($)', kind: 'number' },
    ],
  },
  {
    type: 'enroll_crm_workflow', label: 'Enroll in CRM Workflows', desc: 'Hand the contact to one or more of your CRM-side workflows.',
    fields: [{ key: 'workflowIds', label: 'CRM workflows', kind: 'select' }],
  },
  {
    type: 'wait', label: 'Wait', desc: 'Pause the flow before the next step.',
    fields: [
      { key: 'amount', label: 'Amount', kind: 'number', placeholder: '1' },
      { key: 'unit', label: 'Unit', kind: 'select', options: [
        { value: 'minutes', label: 'Minutes' }, { value: 'hours', label: 'Hours' }, { value: 'days', label: 'Days' },
      ] },
    ],
  },
  {
    type: 'condition', label: 'If / Else', desc: 'Branch the flow based on the contact.',
    fields: [
      { key: 'check', label: 'Condition', kind: 'select', options: CONDITION_CHECKS.map((c) => ({ value: c.value, label: c.label })) },
      { key: 'tag', label: 'Tag', kind: 'text', placeholder: 'vip' },
      { key: 'field', label: 'Field', kind: 'select', options: CONDITION_FIELDS.map((f) => ({ value: f.value, label: f.label })) },
      { key: 'value', label: 'Value', kind: 'text' },
    ],
  },
]

export const ACTION_META_BY_TYPE: Record<string, ActionMeta> = Object.fromEntries(ACTION_META.map((a) => [a.type, a]))
