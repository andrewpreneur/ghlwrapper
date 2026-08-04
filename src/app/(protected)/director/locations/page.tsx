import { redirect } from 'next/navigation'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { query } from '@/lib/db/pool'
import { isSuperAdmin, getAssignedClinicIds, ensurePerLocationConfig } from '@/lib/clinics/context'
import { LocationsAdminClient } from '@/components/director/LocationsAdminClient'

export default async function DirectorLocationsPage() {
  const user = await getAuthUserFromCookies()
  if (!user || !isSuperAdmin(user.email)) redirect('/dashboard')
  await ensurePerLocationConfig()
  const allowed = await getAssignedClinicIds(user.id)

  const { rows: locations } = await query(
    `SELECT c.id, c.name, c.city, c.state, c.is_primary, c.status, c.email, c.phone, c.address_street, c.zip,
            (SELECT count(*) FROM contacts p WHERE p.clinic_id = c.id AND p.deleted_at IS NULL)::int AS contact_count,
            (SELECT count(*) FROM user_profiles up WHERE up.practice_id = c.id AND up.is_active IS NOT FALSE)::int AS staff_count,
            EXISTS(SELECT 1 FROM integrations_config i WHERE i.integration_name = 'GoHighLevel' AND i.clinic_id = c.id AND i.status = 'connected') AS crm_connected
       FROM clinics c
      WHERE COALESCE(c.status, 'active') <> 'inactive'
        ${allowed ? 'AND c.id = ANY($1::uuid[])' : ''}
      ORDER BY c.is_primary DESC, c.name`,
    allowed ? [allowed] : []
  )

  return <LocationsAdminClient locations={locations} canCreate={!allowed} />
}
