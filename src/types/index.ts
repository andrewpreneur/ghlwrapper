export type UserRole = 'Admin' | 'Provider' | 'Staff'

export interface UserProfile {
  id: string
  email: string
  full_name: string | null
  phone: string | null
  timezone: string | null
  role: UserRole
  practice_id: string | null
  created_at: string
  updated_at: string
}

export interface Contact {
  id: string
  first_name: string
  last_name: string
  date_of_birth: string | null
  email: string | null
  primary_phone: string | null
  alternate_phone: string | null
  address_street: string | null
  address_city: string | null
  address_state: string | null
  address_zip: string | null
  address_country: string | null
  preferred_contact_method: string | null
  timezone: string | null
  status: string
  ghl_contact_id: string | null
  tags: string[] | null
  created_at: string
  updated_at: string
}

export interface GHLAppointment {
  id: string
  ghl_event_id: string
  contact_id: string | null
  ghl_contact_id: string | null
  appointment_date: string
  appointment_time: string
  duration_minutes: number
  treatment_type: string | null
  provider_name: string | null
  calendar_id: string | null
  status: string
  notes: string | null
  arrival_status: string | null
  created_at: string
  updated_at: string
  contact?: Contact
}

export interface IntegrationConfig {
  id: string
  integration_name: string
  status: 'connected' | 'disconnected'
  location_id: string | null
  config_data: Record<string, unknown>
  last_sync_at: string | null
  created_at: string
  updated_at: string
}

export interface AuditLog {
  id: string
  user_id: string
  action: string
  resource_type: string
  resource_id: string | null
  old_value: string | null
  new_value: string | null
  timestamp: string
  ip_address: string | null
}
