import { redirect } from 'next/navigation'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { query } from '@/lib/db/pool'
import { isSuperAdmin, getAssignedClinicIds } from '@/lib/clinics/context'
import { UsersClient } from '@/components/admin/UsersClient'

export default async function DirectorStaffPage() {
  const user = await getAuthUserFromCookies()
  if (!user || !isSuperAdmin(user.email)) redirect('/dashboard')
  const allowed = await getAssignedClinicIds(user.id)

  const [{ rows: users }, { rows: clinics }] = await Promise.all([
    query(
      `SELECT * FROM user_profiles ${allowed ? 'WHERE practice_id = ANY($1::uuid[])' : ''} ORDER BY full_name ASC NULLS LAST`,
      allowed ? [allowed] : []
    ),
    query(
      `SELECT id, name FROM clinics WHERE COALESCE(status,'active') <> 'inactive' ${allowed ? 'AND id = ANY($1::uuid[])' : ''} ORDER BY is_primary DESC, name`,
      allowed ? [allowed] : []
    ),
  ])

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-2">
        <h1 className="text-2xl font-bold text-gray-900">Staff</h1>
        <p className="text-sm text-gray-500">Everyone across the locations you manage. Set each person&apos;s role and location.</p>
      </div>
      <UsersClient users={users || []} clinics={clinics || []} />
    </div>
  )
}
