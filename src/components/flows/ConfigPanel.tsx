'use client'
import { useEffect } from 'react'
import { motion } from 'motion/react'
import { Loader2, X } from 'lucide-react'
import { ACTION_META_BY_TYPE, PERSONALIZATION_HINT, type FlowStep } from '@/lib/flows/types'
import { STEP_ICONS } from '@/components/flows/lib'

export interface Pipeline {
  id: string
  name: string
  stages: { id: string; name: string; position: number }[]
}
export interface CrmWorkflowOption { id: string; name: string; status: string }

const inputCls =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-900'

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
          // Condition: only show the tag input for tag-based checks.
          if (step.type === 'condition' && f.key === 'tag' && check !== 'has_tag' && check !== 'no_tag') return null

          // create_opportunity: pipeline + dependent stage selects.
          if (step.type === 'create_opportunity' && f.key === 'pipelineId') {
            return (
              <Field key={f.key} label={f.label}>
                {pipelines === null ? <LoadingSelect /> : (
                  <select
                    value={str('pipelineId')}
                    onChange={(e) => onChange({ pipelineId: e.target.value, pipelineStageId: '' })}
                    className={inputCls}
                  >
                    <option value="">Choose a pipeline…</option>
                    {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )}
              </Field>
            )
          }
          if (step.type === 'create_opportunity' && f.key === 'pipelineStageId') {
            return (
              <Field key={f.key} label={f.label}>
                {pipelines === null ? <LoadingSelect /> : (
                  <select
                    value={str('pipelineStageId')}
                    onChange={(e) => onChange({ pipelineStageId: e.target.value })}
                    disabled={!selectedPipeline}
                    className={`${inputCls} disabled:bg-gray-50 disabled:text-gray-400`}
                  >
                    <option value="">{selectedPipeline ? 'Choose a stage…' : 'Pick a pipeline first'}</option>
                    {(selectedPipeline?.stages || [])
                      .slice()
                      .sort((a, b) => a.position - b.position)
                      .map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                )}
              </Field>
            )
          }

          // enroll_crm_workflow: workflow select, published first.
          if (step.type === 'enroll_crm_workflow' && f.key === 'workflowId') {
            return (
              <Field key={f.key} label={f.label}>
                {sortedWorkflows === null ? <LoadingSelect /> : (
                  <select
                    value={str('workflowId')}
                    onChange={(e) => onChange({ workflowId: e.target.value })}
                    className={inputCls}
                  >
                    <option value="">Choose a workflow…</option>
                    {sortedWorkflows.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}{(w.status || '').toLowerCase() !== 'published' ? ` (${w.status || 'draft'})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )
          }

          if (f.kind === 'select') {
            return (
              <Field key={f.key} label={f.label}>
                <select
                  value={str(f.key)}
                  onChange={(e) => onChange({ [f.key]: e.target.value })}
                  className={inputCls}
                >
                  {!(f.options || []).some((o) => o.value === str(f.key)) && <option value="">Choose…</option>}
                  {(f.options || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Field>
            )
          }

          if (f.kind === 'textarea') {
            return (
              <Field key={f.key} label={f.label} hint={PERSONALIZATION_HINT}>
                <textarea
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
            <Field key={f.key} label={f.label}>
              <input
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

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-gray-700">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[11px] leading-snug text-gray-400">{hint}</span>}
    </label>
  )
}

function LoadingSelect() {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-400">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading…
    </div>
  )
}
