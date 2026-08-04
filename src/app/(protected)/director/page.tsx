import { redirect } from 'next/navigation'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { query } from '@/lib/db/pool'
import { isSuperAdmin, getAssignedClinicIds } from '@/lib/clinics/context'
import { DirectorDashboard } from '@/components/director/DirectorDashboard'

export default async function DirectorPage() {
  const user = await getAuthUserFromCookies()
  // Multi-clinic management is exclusive to the platform super-admin.
  if (!user || !isSuperAdmin(user.email)) redirect('/dashboard')
  const allowed = await getAssignedClinicIds(user.id)

  const { rows: clinics } = await query(
    `SELECT c.id, c.name, c.city, c.state, c.is_primary, c.revenue_goal, c.status,
            (SELECT count(*) FROM contacts p WHERE p.clinic_id = c.id AND p.deleted_at IS NULL)::int AS contact_count,
            COALESCE((SELECT SUM(pay.amount) FROM payments pay
                        JOIN contacts p2 ON p2.id = pay.contact_id
                       WHERE p2.clinic_id = c.id), 0)::numeric AS total_revenue
       FROM clinics c
      WHERE COALESCE(c.status,'active') <> 'inactive'
        ${allowed ? 'AND c.id = ANY($1::uuid[])' : ''}
      ORDER BY c.is_primary DESC, c.name`,
    allowed ? [allowed] : []
  )

  return <DirectorDashboard clinics={clinics} />
}
