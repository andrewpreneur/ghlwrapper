import { query } from '@/lib/db/pool'
import { ConversationsClient, type DeepLinkContact } from '@/components/conversations/ConversationsClient'

interface Props {
  // Next 16: searchParams is a Promise — await it before reading.
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

// Treat the placeholder "Unknown" (CRM contacts with no name) as blank.
const cleanName = (v?: string | null) =>
  v && v.trim() && v.trim().toLowerCase() !== 'unknown' ? v.trim() : ''

// Server component shell — reads the deep-link params, resolves the contact,
// and hands everything to the client component.
export default async function ConversationsPage({ searchParams }: Props) {
  const sp = await searchParams
  const contactId = typeof sp.contactId === 'string' ? sp.contactId.trim() : ''
  const ghlContactId = typeof sp.ghlContactId === 'string' ? sp.ghlContactId.trim() : ''

  let deepLinkContact: DeepLinkContact | null = null
  if (contactId) {
    try {
      const { rows } = await query(
        `SELECT id, first_name, last_name, email, primary_phone, ghl_contact_id
           FROM contacts WHERE id = $1 LIMIT 1`,
        [contactId]
      )
      const c = rows[0]
      if (c) {
        const name =
          [cleanName(c.first_name as string), cleanName(c.last_name as string)].filter(Boolean).join(' ') ||
          (c.email as string | null) ||
          (c.primary_phone as string | null) ||
          'Unknown contact'
        deepLinkContact = {
          id: c.id as string,
          name,
          email: (c.email as string | null) || null,
          phone: (c.primary_phone as string | null) || null,
          ghlContactId: (c.ghl_contact_id as string | null) || null,
        }
      }
    } catch {
      // Bad/unknown id (e.g. not a UUID) — just render the normal inbox.
    }
  }

  return (
    <ConversationsClient
      deepLinkContact={deepLinkContact}
      deepLinkGhlContactId={ghlContactId || null}
    />
  )
}
