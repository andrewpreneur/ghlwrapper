'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import {
  ArrowLeft, Inbox, Loader2, Mail, MessageCircle, MessageSquare, Search, Send,
} from 'lucide-react'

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

// TYPE_SMS → "SMS", TYPE_EMAIL → "Email", TYPE_PHONE → "Phone" …
function typeLabel(t?: string): string {
  if (!t) return ''
  const raw = t.replace(/^TYPE_/i, '').replace(/_/g, ' ')
  const upper = raw.toUpperCase()
  if (upper === 'SMS') return 'SMS'
  if (upper === 'EMAIL') return 'Email'
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()
}

function displayName(c: Conversation): string {
  return c.fullName || c.contactName || c.email || c.phone || 'Unknown contact'
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const chars = (parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')
  return chars.toUpperCase() || '?'
}

export function ConversationsClient() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [notConnected, setNotConnected] = useState(false)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')

  const [selected, setSelected] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingThread, setLoadingThread] = useState(false)

  const [composerType, setComposerType] = useState<'SMS' | 'Email'>('SMS')
  const [subject, setSubject] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  const selectedIdRef = useRef<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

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

  const openConversation = (c: Conversation) => {
    setSelected(c)
    setDraft('')
    setSubject('')
    // Default the composer to the channel this thread last used.
    const last = typeLabel(c.lastMessageType || c.type)
    setComposerType(last === 'Email' ? 'Email' : 'SMS')
    // Clear the unread badge locally once opened.
    if (c.unreadCount) {
      setConversations((prev) => prev.map((x) => (x.id === c.id ? { ...x, unreadCount: 0 } : x)))
    }
  }

  const sendNow = async () => {
    if (!selected || sending) return
    const text = draft.trim()
    if (!text) return
    setSending(true)
    try {
      const r = await fetch('/api/conversations/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: composerType,
          contactId: selected.contactId,
          message: text,
          ...(composerType === 'Email' && subject.trim() ? { subject: subject.trim() } : {}),
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Could not send message')

      // Optimistic append — the poll will reconcile with the CRM copy.
      setMessages((prev) => [...prev, {
        id: (d?.messageId as string) || `local-${Date.now()}`,
        direction: 'outbound',
        body: text,
        dateAdded: new Date().toISOString(),
        messageType: composerType === 'SMS' ? 'TYPE_SMS' : 'TYPE_EMAIL',
        ...(composerType === 'Email' && subject.trim() ? { subject: subject.trim() } : {}),
      }])
      setConversations((prev) => prev.map((c) => (c.id === selected.id
        ? { ...c, lastMessageBody: text, lastMessageDate: new Date().toISOString(), lastMessageType: composerType === 'SMS' ? 'TYPE_SMS' : 'TYPE_EMAIL' }
        : c)))
      setDraft('')
      if (composerType === 'Email') setSubject('')
      toast.success(composerType === 'SMS' ? 'Text message sent' : 'Email sent')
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
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Connect your CRM
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col p-4 lg:p-6 gap-4">
      <Header />

      <div className="flex flex-1 min-h-0 overflow-hidden rounded-xl border border-gray-200 bg-white">
        {/* ── Left: conversation list ── */}
        <div className={`${selected ? 'hidden lg:flex' : 'flex'} w-full lg:w-[340px] xl:w-[380px] lg:shrink-0 flex-col min-h-0 border-r border-gray-200`}>
          <div className="p-3 border-b border-gray-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations…"
                className="w-full rounded-lg border border-gray-200 pl-9 pr-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                            ? 'bg-blue-50/70 border-[#3B82F6]'
                            : 'border-transparent hover:bg-gray-50'
                        }`}
                      >
                        <div className="h-10 w-10 shrink-0 rounded-full bg-[#3B82F6]/20 text-[#1D4ED8] flex items-center justify-center text-sm font-semibold">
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
                              <span className="ml-auto shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white min-w-[18px] text-center">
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
        <div className={`${selected ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 flex-col min-h-0`}>
          {!selected ? (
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
                <div className="h-9 w-9 shrink-0 rounded-full bg-[#3B82F6]/20 text-[#1D4ED8] flex items-center justify-center text-sm font-semibold">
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
                                ? 'bg-blue-600 text-white rounded-2xl rounded-br-sm'
                                : 'bg-white border border-gray-200 text-gray-900 rounded-2xl rounded-bl-sm'
                            }`}
                          >
                            {m.subject && (
                              <p className={`mb-1 text-xs font-semibold ${out ? 'text-blue-100' : 'text-gray-500'}`}>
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
              <div className="border-t border-gray-200 p-3">
                <div className="mb-2 inline-flex rounded-lg border border-gray-200 p-0.5">
                  {(['SMS', 'Email'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setComposerType(t)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        composerType === t ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {t === 'SMS' ? <MessageCircle className="h-3.5 w-3.5" /> : <Mail className="h-3.5 w-3.5" />}
                      {t}
                    </button>
                  ))}
                </div>

                {composerType === 'Email' && (
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject"
                    className="mb-2 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                    placeholder={composerType === 'SMS' ? 'Type a text message…' : 'Write your email…'}
                    className="flex-1 resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={sendNow}
                    disabled={sending || !draft.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {sending ? 'Sending…' : 'Send'}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-gray-400">Press ⌘+Enter to send</p>
              </div>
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
        <MessageSquare className="h-6 w-6 text-[#1D4ED8]" /> Conversations
      </h1>
      <p className="text-sm text-gray-500 mt-0.5">Text and email conversations with your contacts.</p>
    </div>
  )
}
