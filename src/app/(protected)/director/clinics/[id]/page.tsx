import { redirect, notFound } from 'next/navigation'
import { getAuthUserFromCookies } from '@/lib/auth/middleware'
import { query } from '@/lib/db/pool'
import { ClinicManager } from '@/components/director/ClinicManager'

export default async function ManageClinicPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getAuthUserFromCookies()
  if (!user || user.role !== 'Admin') redirect('/dashboard')

  const { rows } = await query(
    `SELECT c.*,
            (SELECT count(*) FROM contacts p WHERE p.clinic_id = c.id AND p.deleted_at IS NULL)::int AS contact_count,
            COALESCE((SELECT SUM(pay.amount) FROM payments pay
                        JOIN contacts p2 ON p2.id = pay.contact_id
                       WHERE p2.clinic_id = c.id), 0)::numeric AS total_revenue
       FROM clinics c WHERE c.id = $1 LIMIT 1`,
    [id]
  )
  if (!rows[0]) notFound()

  return <ClinicManager clinic={rows[0]} />
}
