// Shared contact-filter definitions used by BOTH the client filter builder UI
// and the server-side SQL builder. Keep this file free of server-only imports.

export type FilterOperator =
  | 'is'
  | 'is_not'
  | 'contains'
  | 'not_contains'
  | 'is_empty'
  | 'is_not_empty'

export interface ContactFilter {
  field: string
  operator: FilterOperator
  value?: string
}

export const OPERATORS: { value: FilterOperator; label: string; needsValue: boolean }[] = [
  { value: 'is', label: 'is', needsValue: true },
  { value: 'is_not', label: 'is not', needsValue: true },
  { value: 'contains', label: 'contains', needsValue: true },
  { value: 'not_contains', label: 'does not contain', needsValue: true },
  { value: 'is_empty', label: 'is empty', needsValue: false },
  { value: 'is_not_empty', label: 'is not empty', needsValue: false },
]

// Whitelisted, filterable columns. `column` is interpolated into SQL, so this
// list is the ONLY source of column names — values are always parameterized.
export const FILTER_FIELDS: { field: string; label: string; column: string; type: 'text' | 'date' | 'tags' }[] = [
  { field: 'first_name', label: 'First name', column: 'first_name', type: 'text' },
  { field: 'last_name', label: 'Last name', column: 'last_name', type: 'text' },
  { field: 'email', label: 'Email', column: 'email', type: 'text' },
  { field: 'primary_phone', label: 'Phone', column: 'primary_phone', type: 'text' },
  { field: 'date_of_birth', label: 'Date of birth', column: 'date_of_birth', type: 'date' },
  { field: 'status', label: 'Status', column: 'status', type: 'text' },
  { field: 'address_city', label: 'City', column: 'address_city', type: 'text' },
  { field: 'address_state', label: 'State', column: 'address_state', type: 'text' },
  { field: 'address_zip', label: 'Zip', column: 'address_zip', type: 'text' },
  { field: 'preferred_contact_method', label: 'Preferred contact', column: 'preferred_contact_method', type: 'text' },
  { field: 'tags', label: 'Tags', column: 'tags', type: 'tags' },
  { field: 'ghl_contact_id', label: 'CRM ID', column: 'ghl_contact_id', type: 'text' },
  { field: 'created_at', label: 'Created', column: 'created_at', type: 'date' },
]

const FIELD_MAP = new Map(FILTER_FIELDS.map((f) => [f.field, f]))

/**
 * Build a parameterized WHERE fragment (ANDed conditions) from a filter list.
 * `startIndex` is the next available $N placeholder number.
 * Returns the SQL clause (without a leading AND) and the params to append.
 * Unknown fields and value-requiring operators with no value are skipped.
 */
export function buildFilterSql(
  filters: ContactFilter[],
  startIndex: number
): { clause: string; params: unknown[] } {
  const conditions: string[] = []
  const params: unknown[] = []
  let idx = startIndex

  for (const f of filters) {
    const def = FIELD_MAP.get(f.field)
    if (!def) continue
    const op = OPERATORS.find((o) => o.value === f.operator)
    if (!op) continue
    const value = (f.value ?? '').trim()
    if (op.needsValue && !value) continue

    const col = def.column

    if (def.type === 'tags') {
      // text[] column
      switch (f.operator) {
        case 'is':
          conditions.push(`$${idx} = ANY(COALESCE(${col}, '{}'))`); params.push(value); idx++; break
        case 'is_not':
          conditions.push(`NOT ($${idx} = ANY(COALESCE(${col}, '{}')))`); params.push(value); idx++; break
        case 'contains':
          conditions.push(`EXISTS (SELECT 1 FROM unnest(COALESCE(${col}, '{}')) _t WHERE _t ILIKE $${idx})`); params.push(`%${value}%`); idx++; break
        case 'not_contains':
          conditions.push(`NOT EXISTS (SELECT 1 FROM unnest(COALESCE(${col}, '{}')) _t WHERE _t ILIKE $${idx})`); params.push(`%${value}%`); idx++; break
        case 'is_empty':
          conditions.push(`(${col} IS NULL OR cardinality(${col}) = 0)`); break
        case 'is_not_empty':
          conditions.push(`(${col} IS NOT NULL AND cardinality(${col}) > 0)`); break
      }
      continue
    }

    // Date fields compare on the date part; text fields on the raw column.
    const expr = def.type === 'date' ? `${col}::date::text` : col

    switch (f.operator) {
      case 'is':
        conditions.push(`${expr} = $${idx}`); params.push(value); idx++; break
      case 'is_not':
        conditions.push(`(${expr} IS DISTINCT FROM $${idx})`); params.push(value); idx++; break
      case 'contains':
        conditions.push(`${expr} ILIKE $${idx}`); params.push(`%${value}%`); idx++; break
      case 'not_contains':
        conditions.push(`(${expr} IS NULL OR ${expr} NOT ILIKE $${idx})`); params.push(`%${value}%`); idx++; break
      case 'is_empty':
        conditions.push(`(${col} IS NULL OR ${col}::text = '')`); break
      case 'is_not_empty':
        conditions.push(`(${col} IS NOT NULL AND ${col}::text <> '')`); break
    }
  }

  return { clause: conditions.join(' AND '), params }
}
