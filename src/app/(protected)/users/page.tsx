import { query } from '@/lib/db/pool'
import { UsersClient } from '@/components/admin/UsersClient'

export default async function UsersPage() {
  const [{ rows: users }, { rows: clinics }] = await Promise.all([
    query(`SELECT * FROM user_profiles ORDER BY full_name ASC NULLS LAST`),
    query(`SELECT id, name FROM clinics ORDER BY is_primary DESC, name`).catch(() => ({ rows: [] })),
  ])

  return <UsersClient users={users || []} clinics={clinics || []} />
}
