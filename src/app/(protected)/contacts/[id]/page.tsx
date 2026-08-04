import { query } from '@/lib/db/pool'
import { notFound } from 'next/navigation'
import { formatDate, fullName } from '@/lib/utils'
import { EditableField } from '@/components/contacts/EditableField'
import { getGhlLocationId } from '@/lib/ghl/inviteWebhook'
import { crmContactUrl } from '@/lib/crm/contactUrl'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import Link from 'next/link'
import { ArrowLeft, Calendar, CreditCard, MessageCircle } from 'lucide-react'
import { ContactActionButtons } from '@/components/contacts/ContactActionButtons'
import { CrmQuickActions } from '@/components/crm/CrmQuickActions'

interface Props {
  params: Promise<{ id: string }>
}

export default async function ContactDetailPage({ params }: Props) {
  const { id } = await params

  const [
    { rows: contactRows },
    { rows: appointments },
    { rows: transactions },
  ] = await Promise.all([
    query(`SELECT * FROM contacts WHERE id = $1 LIMIT 1`, [id]),
    query(`SELECT * FROM ghl_appointments_cache WHERE contact_id = $1 ORDER BY appointment_date DESC LIMIT 5`, [id]),
    query(
      `SELECT id, amount, currency, status, source_name, created_at_ghl, synced_at
         FROM ghl_transactions_cache WHERE contact_id = $1
        ORDER BY created_at_ghl DESC NULLS LAST LIMIT 5`,
      [id]
    ).catch(() => ({ rows: [] as Record<string, unknown>[] })),
  ])

  const contact = contactRows[0]

  if (!contact) notFound()

  const crmLocationId = await getGhlLocationId()
  const crmUrl = crmContactUrl(crmLocationId, contact.ghl_contact_id)

  return (
    <div className="p-6 space-y-6">
      {/* Back */}
      <Link href="/contacts" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
        <ArrowLeft className="h-4 w-4" />
        Back to Contacts
      </Link>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-full bg-blue-100 flex items-center justify-center text-lg sm:text-xl font-bold text-blue-600">
            {contact.first_name[0]}{contact.last_name[0]}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 break-words">{fullName(contact.first_name, contact.last_name)}</h1>
            <div className="flex items-center flex-wrap gap-2 sm:gap-3 mt-1">
              <Badge variant={contact.status === 'Active' ? 'success' : 'secondary'}>
                {contact.status}
              </Badge>
              {contact.ghl_contact_id && (
                <Badge variant="default" className="text-xs">CRM Linked</Badge>
              )}
              {contact.tags && (contact.tags as string[]).length > 0 && (contact.tags as string[]).map((tag: string) => (
                <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>
              ))}
            </div>
          </div>
        </div>
        <div className="flex items-center flex-wrap gap-2 shrink-0">
          {crmUrl && (
            <a
              href={crmUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open conversation in CRM"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/5 px-3 py-2 text-sm font-medium text-[#1D4ED8] hover:bg-[#3B82F6]/10"
            >
              <MessageCircle className="h-4 w-4" /> Chat
            </a>
          )}
          <CrmQuickActions context="contact" contactId={contact.ghl_contact_id || undefined} />
          <ContactActionButtons contact={contact} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column */}
        <div className="space-y-4 lg:col-span-2">
          {/* Details */}
          <Card>
            <CardHeader><CardTitle>Details</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 gap-4 text-sm">
              <EditableField contactId={id} field="first_name" label="First Name" value={contact.first_name === 'Unknown' ? '' : contact.first_name} />
              <EditableField contactId={id} field="last_name" label="Last Name" value={contact.last_name} />
              <EditableField contactId={id} field="email" label="Email" value={contact.email} type="email" />
              <EditableField contactId={id} field="primary_phone" label="Phone" value={contact.primary_phone} type="tel" />
              <EditableField contactId={id} field="alternate_phone" label="Alt. Phone" value={contact.alternate_phone} type="tel" />
              <EditableField contactId={id} field="date_of_birth" label="Date of Birth" value={contact.date_of_birth} type="date" />
              <EditableField contactId={id} field="preferred_contact_method" label="Contact Pref." value={contact.preferred_contact_method} type="select" options={['SMS', 'Email', 'Phone']} />
              <EditableField contactId={id} field="address_street" label="Address" value={contact.address_street} className="col-span-2" />
              <EditableField contactId={id} field="address_city" label="City" value={contact.address_city} />
              <EditableField contactId={id} field="address_state" label="State" value={contact.address_state} />
              <EditableField contactId={id} field="address_zip" label="ZIP" value={contact.address_zip} />
            </CardContent>
          </Card>

          {/* Payments */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2"><CreditCard className="h-4 w-4" /> Recent Payments</span>
                <Link href="/payments" className="text-sm text-blue-600 hover:text-blue-700 font-normal">
                  View all →
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!transactions || transactions.length === 0 ? (
                <p className="text-sm text-gray-400">No payments recorded</p>
              ) : (
                <div className="space-y-2">
                  {transactions.map((t: Record<string, unknown>) => (
                    <div key={t.id as string} className="flex items-center justify-between p-3 rounded-lg bg-gray-50">
                      <div>
                        <p className="text-sm font-medium text-gray-900">
                          {new Intl.NumberFormat('en-US', { style: 'currency', currency: (t.currency as string) || 'USD' }).format(Number(t.amount) || 0)}
                        </p>
                        <p className="text-xs text-gray-500">
                          {(t.source_name as string) || 'Payment'} · {formatDate((t.created_at_ghl || t.synced_at) as string)}
                        </p>
                      </div>
                      <Badge variant={String(t.status).toLowerCase() === 'succeeded' ? 'success' : 'secondary'}>
                        {t.status as string}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-4">
          {/* Quick Actions */}
          <Card>
            <CardHeader><CardTitle>Quick Actions</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <Link
                href={`/calendar?contactId=${id}`}
                className="w-full flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
              >
                <Calendar className="h-4 w-4" /> View Schedule
              </Link>
            </CardContent>
          </Card>

          {/* Appointments */}
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Calendar className="h-4 w-4" /> Recent Appointments</CardTitle></CardHeader>
            <CardContent>
              {!appointments || appointments.length === 0 ? (
                <p className="text-sm text-gray-400">No recent appointments</p>
              ) : (
                <div className="space-y-2">
                  {appointments.map((appt: Record<string, unknown>) => (
                    <div key={appt.id as string} className="p-2 rounded-lg bg-gray-50 text-sm">
                      <p className="font-medium text-gray-900">{formatDate(appt.appointment_date as string)}</p>
                      <p className="text-gray-500">{appt.treatment_type as string || 'Appointment'}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
