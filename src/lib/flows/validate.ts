import type { FlowStep } from './types'
import { ACTION_META_BY_TYPE } from './types'

// Recursively validate a steps array (types known, branches well-formed).
// Shared by the flows REST API and the MCP server.
export function validateSteps(steps: unknown, depth = 0): string | null {
  if (!Array.isArray(steps)) return 'steps must be an array'
  if (depth > 6) return 'flow is nested too deeply'
  for (const s of steps as FlowStep[]) {
    if (!s || typeof s !== 'object') return 'invalid step'
    if (!s.id || typeof s.id !== 'string') return 'step is missing an id'
    if (!ACTION_META_BY_TYPE[s.type]) return `unknown step type: ${String(s.type)}`
    if (s.type === 'condition') {
      const t = validateSteps(s.then ?? [], depth + 1); if (t) return t
      const e = validateSteps(s.else ?? [], depth + 1); if (e) return e
    }
  }
  return null
}
