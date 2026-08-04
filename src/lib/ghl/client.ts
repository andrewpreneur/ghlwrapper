import axios, { AxiosInstance, AxiosError } from 'axios'
import FormData from 'form-data'

const GHL_BASE_URL = process.env.GHL_API_BASE_URL || 'https://services.leadconnectorhq.com'

export interface GHLConfig {
  token: string
  locationId: string
}

export class GHLClient {
  private client: AxiosInstance
  private locationId: string

  constructor(config: GHLConfig) {
    this.locationId = config.locationId
    this.client = axios.create({
      baseURL: GHL_BASE_URL,
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        Version: '2021-07-28',
      },
      timeout: 30000,
    })

    this.client.interceptors.response.use(
      (response) => response,
      (error: AxiosError) => {
        const status = error.response?.status
        const message = (error.response?.data as Record<string, string>)?.message || error.message
        throw new GHLError(message, status || 0, error.response?.data)
      }
    )
  }

  // ── Contacts ──────────────────────────────────────────────
  async getContact(contactId: string) {
    const { data } = await this.client.get(`/contacts/${contactId}`)
    return data.contact
  }

  async searchContacts(params: { query?: string; email?: string; phone?: string; limit?: number; page?: number }) {
    const { data } = await this.client.post('/contacts/search', {
      locationId: this.locationId,
      ...params,
      limit: params.limit || 100,
      page: params.page || 1,
    })
    return data
  }

  // Fetch every contact for the location. `complete` is true only when we
  // confidently reached the end (used to gate destructive "archive removed
  // contacts" logic — never archive off a partial fetch).
  async getAllContacts(limit = 100): Promise<{ contacts: unknown[]; complete: boolean; total: number | null }> {
    const contacts: unknown[] = []
    let startAfter: string | undefined
    let startAfterId: string | undefined
    let page = 1
    let total: number | null = null
    let complete = false

    while (true) {
      const params: Record<string, unknown> = { locationId: this.locationId, limit }
      // Prefer GHL's cursor; fall back to page-based paging when no cursor is returned.
      if (startAfter || startAfterId) {
        if (startAfter) params.startAfter = startAfter
        if (startAfterId) params.startAfterId = startAfterId
      } else if (page > 1) {
        params.page = page
      }

      const { data } = await this.client.get('/contacts', { params })
      const batch = data.contacts || []
      const meta = data.meta || {}
      if (typeof meta.total === 'number') total = meta.total

      if (batch.length === 0) { complete = true; break }
      contacts.push(...batch)

      // Authoritative stop: we've collected the reported total.
      if (total != null && contacts.length >= total) { complete = true; break }

      if (meta.startAfterId || meta.startAfter) {
        // Advance the cursor.
        startAfter = meta.startAfter
        startAfterId = meta.startAfterId
      } else if (batch.length >= limit) {
        // No cursor but a full page → try the next page number.
        page += 1
      } else {
        // Short page and no cursor → this was the last page.
        complete = true
        break
      }

      if (contacts.length >= 20000) { complete = false; break } // safety cap
    }

    return { contacts, complete, total }
  }

  async upsertContact(contactData: Record<string, unknown>) {
    // GHL requires a valid phone format (E.164) and at least one of email/phone.
    // Normalize here so a contact entered as "(555) 123-4567" isn't rejected.
    const payload: Record<string, unknown> = { ...contactData, locationId: this.locationId }
    const normalizedPhone = normalizePhone(payload.phone)
    if (normalizedPhone) payload.phone = normalizedPhone
    else delete payload.phone
    if (!payload.email) delete payload.email

    const { data } = await this.client.post('/contacts/upsert', payload)
    // Response shape can be { contact: {...} } or the contact object itself.
    return data.contact || data
  }

  async updateContact(contactId: string, updates: Record<string, unknown>) {
    const { data } = await this.client.put(`/contacts/${contactId}`, updates)
    return data.contact
  }

  // Add tags to a contact (triggers tag-based CRM workflows, e.g. consent forms).
  async addContactTags(contactId: string, tags: string[]) {
    const { data } = await this.client.post(`/contacts/${contactId}/tags`, { tags })
    return data
  }

  async removeContactTags(contactId: string, tags: string[]) {
    const { data } = await this.client.delete(`/contacts/${contactId}/tags`, { data: { tags } })
    return data
  }

  async createContactTask(contactId: string, task: { title: string; body?: string; dueDate?: string; assignedTo?: string }) {
    const { data } = await this.client.post(`/contacts/${contactId}/tasks`, {
      completed: false,
      ...task,
    })
    return data
  }

  // ── Calendars & Appointments ──────────────────────────────
  // GET /calendars/ — all calendars for the location
  // showDrafted=true ensures personal/draft calendars are included
  async getCalendars() {
    const { data } = await this.client.get('/calendars/', {
      params: { locationId: this.locationId, showDrafted: true },
    })
    return (data.calendars || data.data || []) as Record<string, unknown>[]
  }

  // GET /calendars/events — all events in a date range
  // GHL requires startTime/endTime as Unix milliseconds (NOT ISO strings)
  async getCalendarEvents(startMs: number, endMs: number, calendarId?: string) {
    const params: Record<string, unknown> = {
      locationId: this.locationId,
      startTime: startMs,
      endTime: endMs,
    }
    if (calendarId) params.calendarId = calendarId
    const { data } = await this.client.get('/calendars/events', { params })
    return (data.events || []) as Record<string, unknown>[]
  }

  // GET /calendars/events/appointments/:eventId — single appointment by ID
  async getAppointment(eventId: string) {
    const { data } = await this.client.get(`/calendars/events/appointments/${eventId}`)
    return data.appointment || data.event || data
  }

  // PUT /calendars/events/appointments/:eventId — update appointment
  async updateAppointment(eventId: string, updates: Record<string, unknown>) {
    const { data } = await this.client.put(`/calendars/events/appointments/${eventId}`, updates)
    return data.appointment || data.event || data
  }

  // GET /calendars/{calendarId}/free-slots — available booking slots
  // startDate/endDate as Unix milliseconds; range max 31 days
  async getFreeSlots(calendarId: string, startMs: number, endMs: number, timezone?: string) {
    const params: Record<string, unknown> = { startDate: startMs, endDate: endMs }
    if (timezone) params.timezone = timezone
    const { data } = await this.client.get(`/calendars/${calendarId}/free-slots`, { params })
    return data as Record<string, { slots: string[] }>
  }

  // Fetch all appointments across every calendar in the location.
  // GHL's GET /calendars/events requires at least one of calendarId/userId/groupId —
  // the global (no-filter) call returns 422. We iterate every calendar returned by
  // GET /calendars (which includes personal and service_booking types) and merge.
  async getAllAppointmentsForRange(startIso: string, endIso: string) {
    const startMs = new Date(startIso).getTime()
    const endMs = new Date(endIso).getTime()
    const seenIds = new Set<string>()
    const allEvents: Record<string, unknown>[] = []

    const calendars = await this.getCalendars()

    await Promise.allSettled(
      calendars.map(async (cal) => {
        try {
          const events = await this.getCalendarEvents(startMs, endMs, cal.id as string)
          for (const e of events) {
            const id = (e.id || e.eventId) as string
            if (id && !seenIds.has(id)) { seenIds.add(id); allEvents.push(e) }
          }
        } catch { /* per-calendar errors are non-fatal */ }
      })
    )

    return allEvents
  }

  // POST /calendars/events/appointments — create a new appointment
  async createAppointment(payload: {
    calendarId: string
    contactId: string
    startTime: string   // ISO 8601
    endTime: string     // ISO 8601
    title?: string
    appointmentStatus?: string
    ignoreDateRange?: boolean
    toNotify?: boolean
  }) {
    const { data } = await this.client.post('/calendars/events/appointments', {
      ...payload,
      locationId: this.locationId,
      appointmentStatus: payload.appointmentStatus || 'confirmed',
    })
    return data.appointment || data.event || data
  }

  // ── Conversations & Messaging ─────────────────────────────
  // Channel types per the CRM API: SMS, Email, WhatsApp, IG (Instagram),
  // FB (Facebook Messenger), Live_Chat, Custom. Social channels enforce a
  // messaging window (send fails outside it — surface the CRM error).
  async sendMessage(payload: {
    type: 'SMS' | 'Email' | 'WhatsApp' | 'IG' | 'FB' | 'Live_Chat' | 'Custom'
    contactId: string
    message?: string
    subject?: string
    html?: string
  }) {
    const { data } = await this.client.post('/conversations/messages', {
      ...payload,
      locationId: this.locationId,
    })
    return data
  }

  async getConversationMessages(conversationId: string) {
    const { data } = await this.client.get(`/conversations/${conversationId}/messages`)
    return data.messages || []
  }

  // ── Invoices ──────────────────────────────────────────────
  // The invoices list requires altId/altType and a STRING offset.
  async getInvoices(params: { limit?: number; offset?: number } = {}) {
    const { data } = await this.client.get('/invoices/', {
      params: {
        altId: this.locationId, altType: 'location',
        limit: params.limit ?? 100, offset: String(params.offset ?? 0),
      },
    })
    return data.invoices || []
  }

  // ── Orders (Payments) — version 2021-04-15 ────────────────
  async getOrders(params: { limit?: number; offset?: number } = {}): Promise<Record<string, unknown>[]> {
    const { data } = await this.client.get('/payments/orders', {
      headers: { Version: '2021-04-15' },
      params: { altId: this.locationId, altType: 'location', limit: params.limit ?? 100, offset: params.offset ?? 0 },
    })
    return (data.data || data.orders || []) as Record<string, unknown>[]
  }

  // ── Coupons (Payments) — version 2021-04-15 ───────────────
  async getCoupons(): Promise<Record<string, unknown>[]> {
    const { data } = await this.client.get('/payments/coupon/list', {
      headers: { Version: '2021-04-15' },
      params: { altId: this.locationId, altType: 'location', limit: 100, offset: 0 },
    })
    return (data.data || data.coupons || []) as Record<string, unknown>[]
  }

  async createCoupon(body: Record<string, unknown>) {
    const { data } = await this.client.post('/payments/coupon',
      { altId: this.locationId, altType: 'location', ...body }, { headers: { Version: '2021-04-15' } })
    return data
  }

  async updateCoupon(body: Record<string, unknown>) {
    const { data } = await this.client.put('/payments/coupon',
      { altId: this.locationId, altType: 'location', ...body }, { headers: { Version: '2021-04-15' } })
    return data
  }

  async deleteCoupon(id: string) {
    const { data } = await this.client.delete('/payments/coupon', {
      headers: { Version: '2021-04-15' },
      data: { altId: this.locationId, altType: 'location', id },
    })
    return data
  }

  // NOTE: the trailing slash matters — POST /invoices (no slash) 404s.
  async createInvoice(invoiceData: Record<string, unknown>) {
    const { data } = await this.client.post('/invoices/', {
      altId: this.locationId,
      altType: 'location',
      ...invoiceData,
    })
    return data
  }

  // Payment transactions (money actually collected) — version 2021-04-15.
  async getTransactions(params: { limit?: number; offset?: number } = {}): Promise<Record<string, unknown>[]> {
    const { data } = await this.client.get('/payments/transactions', {
      headers: { Version: '2021-04-15' },
      params: {
        altId: this.locationId,
        altType: 'location',
        limit: params.limit ?? 100,
        offset: params.offset ?? 0,
      },
    })
    return (data.data || data.transactions || []) as Record<string, unknown>[]
  }

  // ── Media Library ─────────────────────────────────────────
  async getMediaFolders(): Promise<Array<{ _id: string; name: string; parentId: string | null }>> {
    const { data } = await this.client.get('/medias/files', {
      params: { altId: this.locationId, altType: 'location', type: 'folder' },
    })
    return data.files || []
  }

  async createMediaFolder(name: string, parentId = ''): Promise<{ _id: string; name: string; parentId: string | null }> {
    const { data } = await this.client.post('/medias/folder', {
      altId: this.locationId,
      altType: 'location',
      name,
      parentId,
    })
    return data
  }

  async uploadMediaFile(
    buffer: Buffer,
    filename: string,
    contentType: string,
    folderId?: string
  ): Promise<{ fileId: string; url: string }> {
    const form = new FormData()
    form.append('altId', this.locationId)
    form.append('altType', 'location')
    form.append('name', filename)
    if (folderId) form.append('folderId', folderId)
    form.append('file', buffer, { filename, contentType })

    const { data } = await this.client.post('/medias/upload-file', form, {
      headers: { ...form.getHeaders() },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    })
    return data
  }

  // ── User Profile (connection test) ────────────────────────
  async getUserProfile() {
    const { data } = await this.client.get('/users/profile')
    return data
  }

  // ── Location / Payments ───────────────────────────────────
  async getLocation() {
    const { data } = await this.client.get(`/locations/${this.locationId}`)
    return data.location
  }

  // ── Users (resolve assignedUserId → provider name) ────────
  async getUsers(): Promise<Array<{ id: string; name?: string; firstName?: string; lastName?: string; email?: string }>> {
    const { data } = await this.client.get('/users/', { params: { locationId: this.locationId } })
    return (data.users || data || []) as Array<{ id: string; name?: string; firstName?: string; lastName?: string; email?: string }>
  }

  // ── Subscriptions (GHL Payments) — version 2021-04-15 ─────
  async getSubscriptions(params: { contactId?: string; limit?: number; offset?: number } = {}): Promise<Record<string, unknown>[]> {
    const { data } = await this.client.get('/payments/subscriptions', {
      headers: { Version: '2021-04-15' },
      params: {
        altId: this.locationId,
        altType: 'location',
        limit: params.limit ?? 100,
        offset: params.offset ?? 0,
        ...(params.contactId ? { contactId: params.contactId } : {}),
      },
    })
    // GHL returns { data: [...] } (sometimes { subscriptions: [...] }).
    return (data.data || data.subscriptions || []) as Record<string, unknown>[]
  }

  // ── Appointment & Contact notes — version 2021-04-15 ──────
  async createAppointmentNote(appointmentId: string, body: string, userId?: string) {
    const { data } = await this.client.post(
      `/calendars/appointments/${appointmentId}/notes`,
      { body, ...(userId ? { userId } : {}) },
      { headers: { Version: '2021-04-15' } }
    )
    return data
  }

  async createContactNote(contactId: string, body: string, userId?: string) {
    const { data } = await this.client.post(
      `/contacts/${contactId}/notes`,
      { body, ...(userId ? { userId } : {}) },
      { headers: { Version: '2021-04-15' } }
    )
    return data
  }

  // ── Media rename / delete — version 2021-04-15 ────────────
  async updateMedia(id: string, name: string) {
    const { data } = await this.client.put(
      `/medias/${id}`,
      { altId: this.locationId, altType: 'location', name },
      { headers: { Version: '2021-04-15' } }
    )
    return data
  }

  async deleteMedia(id: string) {
    const { data } = await this.client.delete(`/medias/${id}`, {
      headers: { Version: '2021-04-15' },
      params: { altId: this.locationId, altType: 'location' },
    })
    return data
  }

  // ── Conversations (threads) ───────────────────────────────
  async searchConversations(params: { contactId?: string; query?: string; limit?: number; status?: string; sortBy?: string; sort?: string } = {}): Promise<{ conversations: Record<string, unknown>[]; total: number }> {
    const { data } = await this.client.get('/conversations/search', {
      params: { locationId: this.locationId, limit: params.limit || 50, ...params },
    })
    return { conversations: data.conversations || [], total: Number(data.total ?? 0) }
  }

  async getConversation(conversationId: string) {
    const { data } = await this.client.get(`/conversations/${conversationId}`)
    return data
  }

  // ── Opportunities & Pipelines ─────────────────────────────
  async getPipelines(): Promise<Record<string, unknown>[]> {
    const { data } = await this.client.get('/opportunities/pipelines', {
      params: { locationId: this.locationId },
    })
    return data.pipelines || []
  }

  async searchOpportunities(params: { pipeline_id?: string; q?: string; limit?: number; page?: number; status?: string } = {}): Promise<{ opportunities: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const { data } = await this.client.get('/opportunities/search', {
      params: { location_id: this.locationId, limit: params.limit || 100, ...params },
    })
    return { opportunities: data.opportunities || [], meta: data.meta || {} }
  }

  async createOpportunity(body: Record<string, unknown>) {
    const { data } = await this.client.post('/opportunities/', { locationId: this.locationId, ...body })
    return data.opportunity || data
  }

  async updateOpportunity(id: string, updates: Record<string, unknown>) {
    const { data } = await this.client.put(`/opportunities/${id}`, updates)
    return data.opportunity || data
  }

  // Set open|won|lost|abandoned. (Stage moves go through updateOpportunity —
  // the /status endpoint rejects pipeline/stage fields.)
  async updateOpportunityStatus(id: string, status: string) {
    const { data } = await this.client.put(`/opportunities/${id}/status`, { status })
    return data
  }

  async deleteOpportunity(id: string) {
    const { data } = await this.client.delete(`/opportunities/${id}`)
    return data
  }

  // ── Products & Prices ─────────────────────────────────────
  async getProducts(params: { limit?: number; offset?: number; search?: string } = {}): Promise<{ products: Record<string, unknown>[]; total: number }> {
    const { data } = await this.client.get('/products/', {
      params: { locationId: this.locationId, limit: params.limit || 100, ...params },
    })
    const products = data.products || []
    const total = Array.isArray(data.total) ? Number(data.total[0]?.total ?? products.length) : Number(data.total ?? products.length)
    return { products, total }
  }

  async getProduct(productId: string) {
    const { data } = await this.client.get(`/products/${productId}`, {
      params: { locationId: this.locationId },
    })
    return data
  }

  async getProductPrices(productId: string): Promise<Record<string, unknown>[]> {
    const { data } = await this.client.get(`/products/${productId}/price`, {
      params: { locationId: this.locationId },
    })
    return data.prices || []
  }

  async createProduct(body: Record<string, unknown>) {
    const { data } = await this.client.post('/products/', { locationId: this.locationId, ...body })
    return data
  }

  async updateProduct(productId: string, body: Record<string, unknown>) {
    const { data } = await this.client.put(`/products/${productId}`, { locationId: this.locationId, ...body })
    return data
  }

  async deleteProduct(productId: string) {
    const { data } = await this.client.delete(`/products/${productId}`, {
      params: { locationId: this.locationId },
    })
    return data
  }

  // ── Invoice actions ───────────────────────────────────────
  async getInvoice(invoiceId: string) {
    const { data } = await this.client.get(`/invoices/${invoiceId}`, {
      params: { altId: this.locationId, altType: 'location' },
    })
    return data
  }

  async sendInvoice(invoiceId: string, body: Record<string, unknown> = {}) {
    const { data } = await this.client.post(`/invoices/${invoiceId}/send`, {
      altId: this.locationId,
      altType: 'location',
      ...body,
    })
    return data
  }

  async recordInvoicePayment(invoiceId: string, body: Record<string, unknown>) {
    const { data } = await this.client.post(`/invoices/${invoiceId}/record-payment`, {
      altId: this.locationId,
      altType: 'location',
      ...body,
    })
    return data
  }

  // ── Workflows & Forms ─────────────────────────────────────
  async getWorkflows(): Promise<Record<string, unknown>[]> {
    const { data } = await this.client.get('/workflows/', {
      params: { locationId: this.locationId },
    })
    return data.workflows || []
  }

  async addContactToWorkflow(contactId: string, workflowId: string) {
    const { data } = await this.client.post(`/contacts/${contactId}/workflow/${workflowId}`, {})
    return data
  }

  async removeContactFromWorkflow(contactId: string, workflowId: string) {
    const { data } = await this.client.delete(`/contacts/${contactId}/workflow/${workflowId}`)
    return data
  }

  async getForms(params: { limit?: number; skip?: number } = {}): Promise<{ forms: Record<string, unknown>[]; total: number }> {
    const { data } = await this.client.get('/forms/', {
      params: { locationId: this.locationId, limit: params.limit || 50, ...params },
    })
    return { forms: data.forms || [], total: Number(data.total ?? 0) }
  }

  async getFormSubmissions(params: { formId?: string; limit?: number; page?: number; startAt?: string; endAt?: string; q?: string } = {}): Promise<{ submissions: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const { data } = await this.client.get('/forms/submissions', {
      params: { locationId: this.locationId, limit: params.limit || 50, ...params },
    })
    return { submissions: data.submissions || [], meta: data.meta || {} }
  }
}

// Coerce a free-form phone ("(555) 123-4567", "555.123.4567", "+1 555…") to
// E.164 ("+15551234567"), which GHL accepts. Returns undefined for empty/invalid.
export function normalizePhone(input: unknown): string | undefined {
  if (input === null || input === undefined) return undefined
  const raw = String(input).trim()
  if (!raw) return undefined
  const digits = raw.replace(/[^\d]/g, '')
  if (!digits) return undefined
  if (raw.startsWith('+')) return `+${digits}`
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`
  return `+${digits}`
}

export class GHLError extends Error {
  status: number
  data: unknown

  constructor(message: string, status: number, data?: unknown) {
    super(message)
    this.name = 'GHLError'
    this.status = status
    this.data = data
  }
}
