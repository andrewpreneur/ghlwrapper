// ============================================================
// Flow builder — client-side helpers: icons, default configs,
// step summaries, and immutable tree edits on FlowDefinition.
// ============================================================
import type { ComponentType } from 'react'
import {
  MessageSquare, Mail, Tag, StickyNote, CheckSquare, Target,
  Workflow, Clock, GitBranch,
} from 'lucide-react'
import { InstagramIcon, FacebookIcon, WhatsAppIcon } from '@/components/ui/brand-icons'
import {
  ACTION_META_BY_TYPE, CONDITION_CHECKS, CONDITION_FIELDS,
  type FlowActionType, type FlowDefinition, type FlowPath, type FlowStep,
} from '@/lib/flows/types'

export type StepIcon = ComponentType<{ className?: string }>

export const STEP_ICONS: Record<FlowActionType, StepIcon> = {
  send_sms: MessageSquare,
  send_email: Mail,
  send_instagram: InstagramIcon,
  send_facebook: FacebookIcon,
  send_whatsapp: WhatsAppIcon,
  add_tag: Tag,
  remove_tag: Tag,
  add_note: StickyNote,
  create_task: CheckSquare,
  create_opportunity: Target,
  enroll_crm_workflow: Workflow,
  wait: Clock,
  condition: GitBranch,
}

/** Palette grouping for the action picker. */
export const ACTION_GROUPS: { label: string; types: FlowActionType[] }[] = [
  { label: 'Messaging', types: ['send_sms', 'send_email', 'send_instagram', 'send_facebook', 'send_whatsapp'] },
  { label: 'CRM', types: ['add_tag', 'remove_tag', 'add_note', 'create_task', 'create_opportunity', 'enroll_crm_workflow'] },
  { label: 'Logic', types: ['wait', 'condition'] },
]

export function defaultConfig(type: FlowActionType): Record<string, unknown> {
  if (type === 'wait') return { amount: 1, unit: 'days' }
  if (type === 'condition') return { check: 'has_tag', tag: '' }
  if (type === 'enroll_crm_workflow') return { workflowIds: [] }
  const meta = ACTION_META_BY_TYPE[type]
  return Object.fromEntries((meta?.fields || []).map((f) => [f.key, '']))
}

export function makeStep(type: FlowActionType): FlowStep {
  const step: FlowStep = { id: crypto.randomUUID(), type, config: defaultConfig(type) }
  if (type === 'condition') { step.then = []; step.else = [] }
  return step
}

const truncate = (s: string, n = 40) => (s.length > n ? s.slice(0, n).trimEnd() + '…' : s)

/** One-line config summary shown on the node card. */
export function summarize(step: FlowStep): string {
  const c = step.config || {}
  const str = (k: string) => (typeof c[k] === 'string' ? (c[k] as string).trim() : '')
  const num = (k: string) => (typeof c[k] === 'number' ? (c[k] as number) : Number(c[k]) || 0)

  switch (step.type) {
    case 'send_sms':
    case 'send_instagram':
    case 'send_facebook':
    case 'send_whatsapp':
      return str('message') ? truncate(str('message')) : 'Write a message'
    case 'send_email':
      return str('subject') || str('message') ? truncate(str('subject') || str('message')) : 'Write an email'
    case 'add_tag':
      return str('tags') ? `Add: ${truncate(str('tags'), 34)}` : 'Choose tags'
    case 'remove_tag':
      return str('tags') ? `Remove: ${truncate(str('tags'), 30)}` : 'Choose tags'
    case 'add_note':
      return str('body') ? truncate(str('body')) : 'Write a note'
    case 'create_task':
      return str('title') ? truncate(str('title')) : 'Name the task'
    case 'create_opportunity':
      return str('name') ? truncate(str('name')) : 'Set up the opportunity'
    case 'enroll_crm_workflow': {
      const ids = Array.isArray(c.workflowIds)
        ? (c.workflowIds as unknown[]).filter((x) => typeof x === 'string' && x)
        : str('workflowId') ? [str('workflowId')] : []
      return ids.length
        ? `${ids.length} CRM workflow${ids.length === 1 ? '' : 's'} selected`
        : 'Choose CRM workflows'
    }
    case 'wait': {
      const amount = num('amount') || 0
      const unit = str('unit') || 'days'
      if (!amount) return 'Set a delay'
      return `Wait ${amount} ${amount === 1 ? unit.replace(/s$/, '') : unit}`
    }
    case 'condition': {
      const check = str('check')
      const label = CONDITION_CHECKS.find((x) => x.value === check)?.label
      if (check === 'has_tag') return str('tag') ? `Has tag: ${truncate(str('tag'), 30)}` : 'Choose a tag'
      if (check === 'no_tag') return str('tag') ? `No tag: ${truncate(str('tag'), 31)}` : 'Choose a tag'
      if (check === 'field_equals' || check === 'field_contains') {
        const fieldLabel = CONDITION_FIELDS.find((f) => f.value === str('field'))?.label
        if (fieldLabel && str('value')) {
          return `${fieldLabel} ${check === 'field_equals' ? 'is' : 'contains'} “${truncate(str('value'), 20)}”`
        }
        return label || 'Pick a condition'
      }
      return label || 'Pick a condition'
    }
    default:
      return ''
  }
}

// ── Immutable tree edits ─────────────────────────────────────
// A "container" path addresses a steps ARRAY: alternating pairs of
// (step index, 'then' | 'else'), e.g. [] = top level, [0,'then'] = the
// Yes-branch of the first step. Every edit deep-clones the definition.

function branchAt(def: FlowDefinition, container: FlowPath): FlowStep[] {
  let arr = def.steps
  for (let i = 0; i + 1 < container.length; i += 2) {
    const step = arr[container[i] as number]
    const key = container[i + 1] as 'then' | 'else'
    if (!step[key]) step[key] = []
    arr = step[key]!
  }
  return arr
}

export function insertStep(def: FlowDefinition, container: FlowPath, index: number, step: FlowStep): FlowDefinition {
  const next = structuredClone(def)
  branchAt(next, container).splice(index, 0, step)
  return next
}

export function removeStep(def: FlowDefinition, container: FlowPath, index: number): FlowDefinition {
  const next = structuredClone(def)
  branchAt(next, container).splice(index, 1)
  return next
}

export function updateStepConfig(def: FlowDefinition, id: string, patch: Record<string, unknown>): FlowDefinition {
  const next = structuredClone(def)
  const visit = (steps: FlowStep[]): boolean => {
    for (const s of steps) {
      if (s.id === id) { s.config = { ...s.config, ...patch }; return true }
      if (s.then && visit(s.then)) return true
      if (s.else && visit(s.else)) return true
    }
    return false
  }
  visit(next.steps)
  return next
}

/** The step at (container, index), or null. Never mutates. */
export function stepAt(def: FlowDefinition, container: FlowPath, index: number): FlowStep | null {
  let arr: FlowStep[] | undefined = def.steps
  for (let i = 0; i + 1 < container.length; i += 2) {
    const step: FlowStep | undefined = arr?.[container[i] as number]
    arr = step?.[container[i + 1] as 'then' | 'else']
  }
  return arr?.[index] ?? null
}

export function isSamePath(a: FlowPath, b: FlowPath): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

/** True when `path` descends into the subtree of the step at (container, index). */
export function isWithinStep(container: FlowPath, index: number, path: FlowPath): boolean {
  const prefix = [...container, index]
  return path.length > prefix.length && prefix.every((v, i) => v === path[i])
}

/**
 * Move a step from one insert point to another, adjusting the target for the
 * index shift caused by the removal (same-container moves AND targets whose
 * path passes through the source container past the removed index).
 * No-ops when the target is inside the moved step's own subtree — callers
 * should reject that case up front for user feedback.
 */
export function moveStep(
  def: FlowDefinition,
  src: { container: FlowPath; index: number; id?: string },
  target: { container: FlowPath; index: number },
): FlowDefinition {
  const step = stepAt(def, src.container, src.index)
  if (!step || (src.id && step.id !== src.id)) return def
  if (isWithinStep(src.container, src.index, target.container)) return def

  const container = [...target.container]
  let index = target.index
  if (isSamePath(src.container, container)) {
    if (index === src.index || index === src.index + 1) return def // dropping where it already sits
    if (index > src.index) index -= 1
  } else if (
    src.container.length < container.length &&
    src.container.every((v, i) => v === container[i])
  ) {
    const pos = src.container.length
    if ((container[pos] as number) > src.index) container[pos] = (container[pos] as number) - 1
  }

  const removed = removeStep(def, src.container, src.index)
  return insertStep(removed, container, index, structuredClone(step))
}

export function findStep(def: FlowDefinition, id: string): FlowStep | null {
  const visit = (steps: FlowStep[]): FlowStep | null => {
    for (const s of steps) {
      if (s.id === id) return s
      const hit = (s.then && visit(s.then)) || (s.else && visit(s.else))
      if (hit) return hit
    }
    return null
  }
  return visit(def.steps)
}
