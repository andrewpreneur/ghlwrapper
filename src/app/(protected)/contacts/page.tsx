import { query } from '@/lib/db/pool'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { getActiveClinicScope } from '@/lib/clinics/context'
import { getGhlLocationId } from '@/lib/ghl/inviteWebhook'
import { ContactsClient } from '@/components/contacts/ContactsClient'

const DEFAULT_PAGE_SIZE = 20

export default async function ContactsPage() {
  const user = await getAuthUserFromCookies()
  // Location scoping — active location only (super admins can switch).
  const clinicId = await getActiveClinicScope(user?.role, user?.email)
  const crmLocationId = await getGhlLocationId()

  const where = clinicId ? `p.deleted_at IS NULL AND p.clinic_id = $1` : `p.deleted_at IS NULL`
  const whereParams = clinicId ? [clinicId] : []

  const [{ rows: contacts }, { rows: countRows }] = await Promise.all([
    query(
      `SELECT p.* FROM contacts p WHERE ${where}
       ORDER BY p.last_name ASC, p.first_name ASC LIMIT ${DEFAULT_PAGE_SIZE} OFFSET 0`,
      whereParams
    ),
    query<{ count: string }>(`SELECT COUNT(*)::int AS count FROM contacts p WHERE ${where}`, whereParams),
  ])

  const total = Number(countRows[0]?.count || 0)

  return (
    <ContactsClient
      contacts={contacts || []}
      total={total}
      pageSize={DEFAULT_PAGE_SIZE}
      crmLocationId={crmLocationId}
    />
  )
}
