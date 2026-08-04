// Build the CRM (GoHighLevel) contact-detail deep link. Client-safe (no
// server-only imports). Override NEXT_PUBLIC_CRM_BASE_URL for whitelabel CRMs.
const CRM_BASE = process.env.NEXT_PUBLIC_CRM_BASE_URL || 'https://app.gohighlevel.com'

export function crmContactUrl(locationId?: string | null, contactId?: string | null): string | null {
  if (!locationId || !contactId) return null
  return `${CRM_BASE}/v2/location/${locationId}/contacts/detail/${contactId}`
}
