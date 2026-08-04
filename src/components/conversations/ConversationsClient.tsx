'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { motion } from 'motion/react'
import { toast } from 'sonner'
// NOTE: this lucide-react version has no brand icons (Instagram/Facebook were
// removed upstream), so brand marks live in @/components/ui/brand-icons.
import {
  AlertTriangle, ArrowLeft, Inbox, Loader2, Mail, MessageCircle,
  MessageSquare, Search, Send, type LucideIcon,
} from 'lucide-react'
import { InstagramIcon, FacebookIcon, WhatsAppIcon } from '@/components/ui/brand-icons'

interface Conversation {
  id: string
  contactId: string
  fullName?: string
  contactName?: string
  email?: string
  phone?: string
  lastMessageBody?: string
  lastMessageDate?: string | number
  lastMessageType?: string
  unreadCount?: number
  type?: string
}

interface Message {
  id?: string
  direction?: string
  body?: string
  dateAdded?: string | number
  messageType?: string
  subject?: string
  status?: string
}

// Contact passed from the server when /conversations?contactId=… deep-links here.
export interface DeepLinkContact {
  id: string
  name: string
  email?: string | null
  phone?: string | null
  ghlContactId?: string | null
}

// ── send channels ────────────────────────────────────────────
type Channel = 'SMS' | 'Email' | 'WhatsApp' | 'IG' | 'FB'

const CHANNEL_ORDER: Channel[] = ['SMS', 'Email', 'WhatsApp', 'IG', 'FB']

type ChannelIcon = LucideIcon | ((props: { className?: string }) => React.ReactElement)

const CHANNEL_META: Record<Channel, { label: string; icon: ChannelIcon; msgType: string; sent: string }> = {
  SMS: { label: 'SMS', icon: MessageSquare, msgType: 'TYPE_SMS', sent: 'Text message sent' },
  Email: { label: 'Email', icon: Mail, msgType: 'TYPE_EMAIL', sent: 'Email sent' },
  WhatsApp: { label: 'WhatsApp', icon: WhatsAppIcon, msgType: 'TYPE_WHATSAPP', sent: 'WhatsApp message sent' },
  IG: { label: 'Instagram', icon: InstagramIcon, msgType: 'TYPE_INSTAGRAM', sent: 'Instagram message sent' },
  FB: { label: 'Facebook', icon: FacebookIcon, msgType: 'TYPE_FACEBOOK', sent: 'Facebook message sent' },
}

// Map a CRM message/conversation type (TYPE_SMS, TYPE_INSTAGRAM, …) to a send channel.
function messagePlatform(t?: string): Channel | null {
  if (!t) return null
  const u = t.toUpperCase()
  if (u.includes('SMS')) return 'SMS'
  if (u.includes('EMAIL')) return 'Email'
  if (u.includes('WHATSAPP')) return 'WhatsApp'
  if (u.includes('INSTAGRAM') || u === 'IG' || u === 'TYPE_IG') return 'IG'
  if (u.includes('FACEBOOK') || u === 'FB' || u === 'TYPE_FB') return 'FB'
  return null
}

// ── date helpers (lastMessageDate can be epoch ms or an ISO string) ──
function toDate(v: string | number | undefined): Date | null {
  if (v === undefined || v === null || v === '') return null
  const n = typeof v === 'number' ? v : /^\d+$/.test(String(v)) ? Number(v) : NaN
  const d = Number.isFinite(n) ? new Date(n) : new Date(String(v))
  return isNaN(d.getTime()) ? null : d
}

function relativeTime(v: string | number | undefined): string {
  const d = toDate(v)
  if (!d) return ''
  const diff = Date.now() - d.getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'now'
  if (min < 60) return `${min}m`
  const hrs = Math.floor(min / 60)
  if (hrs < 24) return `${hrs}h`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function messageTime(v: string | number | undefined): string {
  const d = toDate(v)
  if (!d) return ''
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric', minute: '2-digit',
  })
}

// TYPE_SMS → "SMS", TYPE_EMAIL → "Email", TYPE_INSTAGRAM → "Instagram", …
function typeLabel(t?: string): string {
  if (!t) return ''
  const raw = t.replace(/^TYPE_/i, '').replace(/_/g, ' ')
  const upper = raw.toUpperCase()
  if (upper === 'SMS') return 'SMS'
  if (upper === 'EMAIL') return 'Email'
  if (upper === 'INSTAGRAM' || upper === 'IG') return 'Instagram'
  if (upper === 'FACEBOOK' || upper === 'FB') return 'Facebook'
  if (upper === 'WHATSAPP') return 'WhatsApp'
  if (upper === 'LIVE CHAT') return 'Live Chat'
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()
}

// Instagram/Facebook 7-day messaging window: warn when the contact's last
// inbound message on that platform is older than 7 days (or absent).
function messagingWindowWarning(channel: Channel, messages: Message[]): string | null {
  if (channel !== 'IG' && channel !== 'FB') return null
  let newest = 0
  for (const m of messages) {
    if ((m.direction || '').toLowerCase() !== 'inbound') continue
    if (messagePlatform(m.messageType) !== channel) continue
    const d = toDate(m.dateAdded)
    if (d) newest = Math.max(newest, d.getTime())
  }
  const within = newest > 0 && Date.now() - newest <= 7 * 24 * 60 * 60 * 1000
  if (within) return null
  const platform = channel === 'IG' ? 'Instagram' : 'Facebook'
  return `${platform} only allows replies within 7 days of the contact's last message. This send may fail.`
}

function displayName(c: Conversation): string {
  return c.fullName || c.contactName || c.email || c.phone || 'Unknown contact'
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const chars = (parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')
  return chars.toUpperCase() || '?'
}

export function ConversationsClient({ deepLinkContact = null, deepLinkGhlContactId = null }: {
  deepLinkContact?: DeepLinkContact | null
  deepLinkGhlContactId?: string | null
} = {}) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [notConnected, setNotConnected] = useState(false)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')

  const [selected, setSelected] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingThread, setLoadingThread] = useState(false)

  // "New conversation" pane for a deep-linked contact with no conversation yet.
  const [newConvo, setNewConvo] = useState(false)

  const [composerType, setComposerType] = useState<Channel>('SMS')
  const [subject, setSubject] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  const selectedIdRef = useRef<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const deepLinkDone = useRef(false)

  // The contact's CRM id — used for matching conversations and for the first send.
  const deepLinkCrmId = deepLinkGhlContactId || deepLinkContact?.ghlContactId || null

  useEffect(() => { selectedIdRef.current = selected?.id ?? null }, [selected])

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350)
    return () => clearTimeout(t)
  }, [search])

  const loadConversations = useCallback(async (q: string) => {
    try {
      const p = new URLSearchParams()
      if (q) p.set('search', q)
      const r = await fetch(`/api/conversations?${p}`)
      const d = await r.json()
      if (!r.ok) {
        if (d.notConnected) { setNotConnected(true); return }
        throw new Error(d.error || 'Could not load conversations')
      }
      setNotConnected(false)
      setConversations((d.conversations || []) as Conversation[])
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setLoadingList(false)
    }
  }, [])

  useEffect(() => { loadConversations(debounced) }, [debounced, loadConversations])

  const loadMessages = useCallback(async (convId: string, silent = false) => {
    if (!silent) { setLoadingThread(true); setMessages([]) }
    try {
      const r = await fetch(`/api/conversations/${convId}/messages`)
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not load messages')
      // Ignore responses that arrive after the user switched threads.
      if (selectedIdRef.current !== convId) return
      setMessages((d.messages || []) as Message[])
    } catch (e: unknown) {
      if (!silent) toast.error((e as Error).message)
    } finally {
      if (!silent && selectedIdRef.current === convId) setLoadingThread(false)
    }
  }, [])

  // Load the thread on selection + poll it every 15s while it stays open.
  const selectedId = selected?.id
  useEffect(() => {
    if (!selectedId) return
    loadMessages(selectedId)
    const t = setInterval(() => loadMessages(selectedId, true), 15000)
    return () => clearInterval(t)
  }, [selectedId, loadMessages])

  // Auto-scroll to the newest message.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, selectedId, loadingThread])

  const openConversation = useCallback((c: Conversation) => {
    setNewConvo(false)
    setSelected(c)
    setDraft('')
    setSubject('')
    // Default the composer to the channel this thread last used.
    setComposerType(messagePlatform(c.lastMessageType || c.type) ?? 'SMS')
    // Clear the unread badge locally once opened.
    if (c.unreadCount) {
      setConversations((prev) => prev.map((x) => (x.id === c.id ? { ...x, unreadCount: 0 } : x)))
    }
  }, [])

  // Deep link: /conversations?contactId=… — select the contact's conversation,
  // or open the "New conversation" pane if they don't have one yet.
  useEffect(() => {
    if (deepLinkDone.current) return
    if (!deepLinkContact && !deepLinkCrmId) return
    deepLinkDone.current = true
    ;(async () => {
      if (deepLinkCrmId) {
        try {
          const r = await fetch(`/api/conversations?contactId=${encodeURIComponent(deepLinkCrmId)}`)
          const d = await r.json()
          const conv = r.ok ? ((d.conversations || [])[0] as Conversation | undefined) : undefined
          if (conv) { openConversation(conv); return }
        } catch { /* fall through to the new-conversation pane */ }
      }
      if (deepLinkContact) {
        setSelected(null)
        setNewConvo(true)
        setComposerType(deepLinkContact.phone ? 'SMS' : 'Email')
      }
    })()
  }, [deepLinkContact, deepLinkCrmId, openConversation])

  // ── Which channels can this conversation/contact use? ──────
  const channels = useMemo<Channel[]>(() => {
    if (newConvo && deepLinkContact) {
      const s: Channel[] = []
      if (deepLinkContact.phone) s.push('SMS')
      if (deepLinkContact.email) s.push('Email')
      return s
    }
    if (!selected) return []
    const set = new Set<Channel>()
    // Platforms seen anywhere in the conversation/thread.
    for (const t of [selected.lastMessageType, selected.type]) {
      const p = messagePlatform(t)
      if (p) set.add(p)
    }
    for (const m of messages) {
      const p = messagePlatform(m.messageType)
      if (p) set.add(p)
    }
    // SMS/Email are also offered when the contact has a phone/email on file.
    if (selected.phone) set.add('SMS')
    if (selected.email) set.add('Email')
    // Nothing detectable at all — fall back to the classic pair.
    if (set.size === 0) { set.add('SMS'); set.add('Email') }
    return CHANNEL_ORDER.filter((c) => set.has(c))
  }, [selected, messages, newConvo, deepLinkContact])

  // Effective channel: fall back to the first available one when the selected
  // channel isn't offered by this conversation (derived, no effect needed).
  const activeChannel: Channel =
    channels.length === 0 || channels.includes(composerType) ? composerType : channels[0]

  const windowWarning = selected ? messagingWindowWarning(activeChannel, messages) : null

  // After the first message to a deep-linked contact, find the conversation the
  // CRM just created and switch the pane over to it.
  const adoptNewConversation = useCallback(async (crmId: string) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const r = await fetch(`/api/conversations?contactId=${encodeURIComponent(crmId)}`)
        const d = await r.json()
        const conv = r.ok ? ((d.conversations || [])[0] as Conversation | undefined) : undefined
        if (conv) {
          openConversation(conv)
          loadConversations(debounced)
          return
        }
      } catch { /* retry */ }
      await new Promise((res) => setTimeout(res, 1200))
    }
    // Not visible yet — refresh the list; it will show up shortly.
    loadConversations(debounced)
  }, [openConversation, loadConversations, debounced])

  const sendNow = async () => {
    const targetCrmId = selected ? selected.contactId : deepLinkCrmId
    if (!targetCrmId || sending) return
    const text = draft.trim()
    if (!text) return
    setSending(true)
    try {
      const r = await fetch('/api/conversations/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: activeChannel,
          contactId: targetCrmId,
          message: text,
          ...(activeChannel === 'Email' && subject.trim() ? { subject: subject.trim() } : {}),
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not send message')

      if (selected) {
        // Optimistic append — the poll will reconcile with the CRM copy.
        setMessages((prev) => [...prev, {
          id: (d?.messageId as string) || `local-${Date.now()}`,
          direction: 'outbound',
          body: text,
          dateAdded: new Date().toISOString(),
          messageType: CHANNEL_META[activeChannel].msgType,
          ...(activeChannel === 'Email' && subject.trim() ? { subject: subject.trim() } : {}),
        }])
        const convId = selected.id
        setConversations((prev) => prev.map((c) => (c.id === convId
          ? { ...c, lastMessageBody: text, lastMessageDate: new Date().toISOString(), lastMessageType: CHANNEL_META[activeChannel].msgType }
          : c)))
      }
      setDraft('')
      if (activeChannel === 'Email') setSubject('')
      toast.success(CHANNEL_META[activeChannel].sent)
      if (!selected) await adoptNewConversation(targetCrmId)
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  // ── CRM not connected ─────────────────────────────────────
  if (notConnected) {
    return (
      <div className="p-4 lg:p-6 space-y-4">
        <Header />
        <div className="bg-white rounded-xl border border-gray-200 p-10 flex flex-col items-center text-center">
          <MessageSquare className="h-10 w-10 text-gray-300" />
          <h2 className="mt-3 text-base font-semibold text-gray-900">CRM not connected</h2>
          <p className="mt-1 max-w-sm text-sm text-gray-500">
            Connect your CRM in Settings to see conversations and send texts and emails to your contacts.
          </p>
          <Link
            href="/settings/ghl"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-black"
          >
            Connect your CRM
          </Link>
        </div>
      </div>
    )
  }

  const threadOpen = Boolean(selected) || newConvo

  const composerEl = (
    <div className="border-t border-gray-200 p-3">
      {windowWarning && (
        <div className="mb-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
          <span>{windowWarning}</span>
        </div>
      )}

      <div className="mb-2 inline-flex rounded-lg border border-gray-200 p-0.5">
        {channels.map((t) => {
          const { label, icon: Icon } = CHANNEL_META[t]
          return (
            <button
              key={t}
              onClick={() => setComposerType(t)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeChannel === t ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          )
        })}
      </div>

      {activeChannel === 'Email' && (
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject"
          className="mb-2 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900"
        />
      )}

      <div className="flex items-end gap-2">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendNow() }
          }}
          rows={2}
          placeholder={
            activeChannel === 'SMS' ? 'Type a text message…'
              : activeChannel === 'Email' ? 'Write your email…'
              : `Type a ${CHANNEL_META[activeChannel].label} message…`
          }
          className="flex-1 resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900"
        />
        <button
          onClick={sendNow}
          disabled={sending || !draft.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-black disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-gray-400">Press ⌘+Enter to send</p>
    </div>
  )

  return (
    <div className="flex h-full flex-col p-4 lg:p-6 gap-4">
      <Header />

      <div className="flex flex-1 min-h-0 overflow-hidden rounded-xl border border-gray-200 bg-white">
        {/* ── Left: conversation list ── */}
        <div className={`${threadOpen ? 'hidden lg:flex' : 'flex'} w-full lg:w-[340px] xl:w-[380px] lg:shrink-0 flex-col min-h-0 border-r border-gray-200`}>
          <div className="p-3 border-b border-gray-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations…"
                className="w-full rounded-lg border border-gray-200 pl-9 pr-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loadingList ? (
              <div className="p-3 space-y-3">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="flex items-center gap-3 animate-pulse">
                    <div className="h-10 w-10 rounded-full bg-gray-100 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/2 rounded bg-gray-100" />
                      <div className="h-3 w-4/5 rounded bg-gray-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full px-6 py-12 text-center">
                <Inbox className="h-8 w-8 text-gray-300" />
                <p className="mt-2 text-sm font-medium text-gray-900">
                  {debounced ? 'No matches' : 'No conversations yet'}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {debounced
                    ? 'Try a different name, email, or phone number.'
                    : 'Conversations with your contacts will appear here.'}
                </p>
              </div>
            ) : (
              <ul>
                {conversations.map((c, i) => {
                  const name = displayName(c)
                  const active = selected?.id === c.id
                  const unread = Number(c.unreadCount || 0)
                  return (
                    <motion.li
                      key={c.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: Math.min(i * 0.02, 0.3) }}
                    >
                      <button
                        onClick={() => openConversation(c)}
                        className={`w-full text-left px-3 py-3 flex items-start gap-3 border-l-2 transition-colors ${
                          active
                            ? 'bg-gray-100/70 border-[#171717]'
                            : 'border-transparent hover:bg-gray-50'
                        }`}
                      >
                        <div className="h-10 w-10 shrink-0 rounded-full bg-[#171717]/20 text-[#0a0a0a] flex items-center justify-center text-sm font-semibold">
                          {initials(name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className={`truncate text-sm ${unread ? 'font-semibold text-gray-900' : 'font-medium text-gray-900'}`}>
                              {name}
                            </span>
                            <span className="ml-auto shrink-0 text-[11px] text-gray-400">
                              {relativeTime(c.lastMessageDate)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-2">
                            <p className={`truncate text-xs ${unread ? 'text-gray-700' : 'text-gray-500'}`}>
                              {c.lastMessageBody || <span className="italic text-gray-400">No messages yet</span>}
                            </p>
                            {unread > 0 && (
                              <span className="ml-auto shrink-0 rounded-full bg-gray-900 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white min-w-[18px] text-center">
                                {unread > 99 ? '99+' : unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    </motion.li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        {/* ── Right: message thread ── */}
        <div className={`${threadOpen ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 flex-col min-h-0`}>
          {newConvo && deepLinkContact ? (
            <>
              {/* New conversation header */}
              <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
                <button
                  onClick={() => setNewConvo(false)}
                  className="lg:hidden -ml-1 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="h-9 w-9 shrink-0 rounded-full bg-[#171717]/20 text-[#0a0a0a] flex items-center justify-center text-sm font-semibold">
                  {initials(deepLinkContact.name)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">{deepLinkContact.name}</p>
                  <p className="truncate text-xs text-gray-500">
                    {[deepLinkContact.phone, deepLinkContact.email].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto bg-gray-50 px-4 py-4">
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <MessageCircle className="h-8 w-8 text-gray-300" />
                  <p className="mt-2 text-sm font-medium text-gray-900">No conversation yet</p>
                  <p className="mt-1 text-xs text-gray-500">Start one below.</p>
                </div>
              </div>

              {!deepLinkCrmId ? (
                <div className="border-t border-gray-200 p-4">
                  <p className="text-sm text-gray-500">
                    This contact isn&apos;t linked to the CRM yet, so messages can&apos;t be sent.
                  </p>
                </div>
              ) : channels.length === 0 ? (
                <div className="border-t border-gray-200 p-4">
                  <p className="text-sm text-gray-500">
                    Add a phone number or email address to this contact to start a conversation.
                  </p>
                </div>
              ) : (
                composerEl
              )}
            </>
          ) : !selected ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <MessageSquare className="h-10 w-10 text-gray-300" />
              <p className="mt-3 text-sm font-medium text-gray-900">Select a conversation</p>
              <p className="mt-1 text-xs text-gray-500">Choose a conversation on the left to read and reply.</p>
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
                <button
                  onClick={() => setSelected(null)}
                  className="lg:hidden -ml-1 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="h-9 w-9 shrink-0 rounded-full bg-[#171717]/20 text-[#0a0a0a] flex items-center justify-center text-sm font-semibold">
                  {initials(displayName(selected))}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">{displayName(selected)}</p>
                  <p className="truncate text-xs text-gray-500">
                    {[selected.phone, selected.email].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto bg-gray-50 px-4 py-4 space-y-3">
                {loadingThread ? (
                  <div className="flex h-full items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <MessageCircle className="h-8 w-8 text-gray-300" />
                    <p className="mt-2 text-sm text-gray-500">No messages in this conversation yet.</p>
                  </div>
                ) : (
                  messages.map((m, i) => {
                    const out = (m.direction || '').toLowerCase() === 'outbound'
                    const label = typeLabel(m.messageType)
                    return (
                      <motion.div
                        key={m.id || i}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.15 }}
                        className={`flex ${out ? 'justify-end' : 'justify-start'}`}
                      >
                        <div className="max-w-[85%] sm:max-w-[70%]">
                          <div
                            className={`px-3.5 py-2 text-sm shadow-sm ${
                              out
                                ? 'bg-gray-900 text-white rounded-2xl rounded-br-sm'
                                : 'bg-white border border-gray-200 text-gray-900 rounded-2xl rounded-bl-sm'
                            }`}
                          >
                            {m.subject && (
                              <p className={`mb-1 text-xs font-semibold ${out ? 'text-gray-300' : 'text-gray-500'}`}>
                                {m.subject}
                              </p>
                            )}
                            <p className="whitespace-pre-wrap break-words">{m.body || <span className="italic opacity-70">(no text content)</span>}</p>
                          </div>
                          <div className={`mt-1 flex items-center gap-1.5 text-[11px] text-gray-400 ${out ? 'justify-end' : ''}`}>
                            {label && (
                              <span className="rounded-full border border-gray-200 bg-white px-1.5 py-px text-[10px] font-medium text-gray-500">
                                {label}
                              </span>
                            )}
                            <span>{messageTime(m.dateAdded)}</span>
                          </div>
                        </div>
                      </motion.div>
                    )
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              {composerEl}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Header() {
  return (
    <div className="shrink-0">
      <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
        <MessageSquare className="h-6 w-6 text-[#0a0a0a]" /> Conversations
      </h1>
      <p className="text-sm text-gray-500 mt-0.5">Text, email, and social conversations with your contacts.</p>
    </div>
  )
}
