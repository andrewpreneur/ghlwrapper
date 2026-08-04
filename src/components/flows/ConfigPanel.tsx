'use client'
import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { Loader2, X } from 'lucide-react'
import { ACTION_META_BY_TYPE, type FlowStep } from '@/lib/flows/types'
import { STEP_ICONS } from '@/components/flows/lib'
import { Dropdown, InsertValueButton, MultiDropdown, type DropdownOption } from '@/components/flows/Dropdown'

export interface Pipeline {
  id: string
  name: string
  stages: { id: string; name: string; position: number }[]
}
export interface CrmWorkflowOption { id: string; name: string; status: string }

const inputCls =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900'

const VALUES_HINT = "Values fill from the contact's CRM record"

export function ConfigPanel({ step, onChange, onClose, pipelines, onNeedPipelines, crmWorkflows, onNeedWorkflows }: {
  step: FlowStep
  onChange: (patch: Record<string, unknown>) => void
  onClose: () => void
  pipelines: Pipeline[] | null
  onNeedPipelines: () => void
  crmWorkflows: CrmWorkflowOption[] | null
  onNeedWorkflows: () => void
}) {
  const meta = ACTION_META_BY_TYPE[step.type]
  const Icon = STEP_ICONS[step.type]
  const cfg = step.config || {}
  const str = (k: string) => (typeof cfg[k] === 'string' ? (cfg[k] as string) : '')
  const raw = (k: string) => cfg[k]

  // Refs to personalization-capable inputs so "Insert value" can splice the
  // token at the current cursor position.
  const fieldRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({})

  const insertToken = (key: string, token: string) => {
    const el = fieldRefs.current[key]
    const current = str(key)
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : current.length
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : start
    onChange({ [key]: current.slice(0, start) + token + current.slice(end) })
    // Restore focus + put the caret after the inserted token once React
    // has re-rendered the controlled input.
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      const pos = start + token.length
      el.setSelectionRange(pos, pos)
    })
  }

  useEffect(() => {
    if (step.type === 'create_opportunity') onNeedPipelines()
    if (step.type === 'enroll_crm_workflow') onNeedWorkflows()
  }, [step.type, onNeedPipelines, onNeedWorkflows])

  const check = str('check')
  const selectedPipeline = pipelines?.find((p) => p.id === str('pipelineId')) || null
  const sortedWorkflows = crmWorkflows
    ? [...crmWorkflows].sort((a, b) =>
        Number((b.status || '').toLowerCase() === 'published') - Number((a.status || '').toLowerCase() === 'published'))
    : null

  // Legacy migration: a single `workflowId` string becomes a one-item array.
  const workflowValues: string[] = Array.isArray(raw('workflowIds'))
    ? (raw('workflowIds') as unknown[]).filter((x): x is string => typeof x === 'string' && x !== '')
    : str('workflowId') ? [str('workflowId')] : []

  return (
    <motion.aside
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-x-0 bottom-0 z-40 max-h-[70vh] overflow-y-auto rounded-t-2xl border-t border-gray-200 bg-white shadow-2xl lg:static lg:z-auto lg:h-full lg:max-h-none lg:w-[360px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gray-100 bg-white p-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-700">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-gray-900">{meta?.label || step.type}</h2>
            <p className="truncate text-xs text-gray-500">{meta?.desc}</p>
          </div>
        </div>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="Close panel">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-4 p-4 pb-8">
        {(meta?.fields || []).map((f) => {
          // Condition: tag input only for tag checks; field + value inputs
          // only for the field_equals / field_contains checks.
          if (step.type === 'condition') {
            if (f.key === 'tag' && check !== 'has_tag' && check !== 'no_tag') return null
            if ((f.key === 'field' || f.key === 'value') && check !== 'field_equals' && check !== 'field_contains') return null
          }

          const personalizable =
            f.key === 'message' || f.key === 'subject' ||
            (step.type === 'add_note' && f.key === 'body') ||
            (step.type === 'create_task' && f.key === 'title') ||
            (step.type === 'create_opportunity' && f.key === 'name')

          // create_opportunity: pipeline + dependent stage dropdowns.
          if (step.type === 'create_opportunity' && f.key === 'pipelineId') {
            return (
              <Field key={f.key} label={f.label}>
                {pipelines === null ? <LoadingSelect /> : (
                  <Dropdown
                    value={str('pipelineId')}
                    options={pipelines.map((p) => ({ value: p.id, label: p.name }))}
                    onChange={(v) => onChange({ pipelineId: v, pipelineStageId: '' })}
                    placeholder="Choose a pipeline…"
                  />
                )}
              </Field>
            )
          }
          if (step.type === 'create_opportunity' && f.key === 'pipelineStageId') {
            return (
              <Field key={f.key} label={f.label}>
                {pipelines === null ? <LoadingSelect /> : (
                  <Dropdown
                    value={str('pipelineStageId')}
                    options={(selectedPipeline?.stages || [])
                      .slice()
                      .sort((a, b) => a.position - b.position)
                      .map((s) => ({ value: s.id, label: s.name }))}
                    onChange={(v) => onChange({ pipelineStageId: v })}
                    disabled={!selectedPipeline}
                    placeholder={selectedPipeline ? 'Choose a stage…' : 'Pick a pipeline first'}
                  />
                )}
              </Field>
            )
          }

          // enroll_crm_workflow: multi-select, published workflows first.
          if (step.type === 'enroll_crm_workflow' && f.key === 'workflowIds') {
            return (
              <Field key={f.key} label={f.label}>
                {sortedWorkflows === null ? <LoadingSelect /> : (
                  <MultiDropdown
                    values={workflowValues}
                    options={sortedWorkflows.map((w) => ({
                      value: w.id,
                      label: `${w.name}${(w.status || '').toLowerCase() !== 'published' ? ` (${w.status || 'draft'})` : ''}`,
                    }))}
                    onChange={(vals) => onChange({ workflowIds: vals })}
                    placeholder="Choose workflows…"
                  />
                )}
              </Field>
            )
          }

          if (f.kind === 'select') {
            return (
              <Field key={f.key} label={f.label}>
                <Dropdown
                  value={str(f.key)}
                  options={(f.options || []) as DropdownOption[]}
                  onChange={(v) => onChange({ [f.key]: v })}
                />
              </Field>
            )
          }

          if (f.kind === 'textarea') {
            return (
              <Field
                key={f.key}
                label={f.label}
                hint={personalizable ? VALUES_HINT : undefined}
                action={personalizable ? <InsertValueButton onInsert={(t) => insertToken(f.key, t)} /> : undefined}
              >
                <textarea
                  ref={(el) => { fieldRefs.current[f.key] = el }}
                  value={str(f.key)}
                  onChange={(e) => onChange({ [f.key]: e.target.value })}
                  placeholder={f.placeholder}
                  rows={4}
                  className={`${inputCls} resize-y`}
                />
              </Field>
            )
          }

          if (f.kind === 'number') {
            const v = raw(f.key)
            return (
              <Field key={f.key} label={f.label}>
                <input
                  type="number"
                  value={typeof v === 'number' ? v : typeof v === 'string' ? v : ''}
                  onChange={(e) => onChange({ [f.key]: e.target.value === '' ? '' : Number(e.target.value) })}
                  placeholder={f.placeholder}
                  className={inputCls}
                />
              </Field>
            )
          }

          // text | tags
          return (
            <Field
              key={f.key}
              label={f.label}
              hint={personalizable ? VALUES_HINT : undefined}
              action={personalizable ? <InsertValueButton onInsert={(t) => insertToken(f.key, t)} /> : undefined}
            >
              <input
                ref={(el) => { fieldRefs.current[f.key] = el }}
                type="text"
                value={str(f.key)}
                onChange={(e) => onChange({ [f.key]: e.target.value })}
                placeholder={f.placeholder}
                className={inputCls}
              />
            </Field>
          )
        })}
      </div>
    </motion.aside>
  )
}

function Field({ label, hint, action, children }: {
  label: string
  hint?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-700">{label}</span>
        {action}
      </div>
      {children}
      {hint && <span className="mt-1.5 block text-[11px] leading-snug text-gray-400">{hint}</span>}
    </div>
  )
}

function LoadingSelect() {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-400">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
    </div>
  )
}
