import { query } from '@/lib/db/pool'
import { notFound } from 'next/navigation'
import { ContactEditForm } from '@/components/contacts/ContactEditForm'

interface Props {
  params: Promise<{ id: string }>
}

export default async function ContactEditPage({ params }: Props) {
  const { id } = await params
  const { rows } = await query(`SELECT * FROM contacts WHERE id = $1 LIMIT 1`, [id])
  const contact = rows[0]
  if (!contact) notFound()
  return <ContactEditForm contact={contact} />
}
