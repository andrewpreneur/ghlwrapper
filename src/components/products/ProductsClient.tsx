'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'motion/react'
import { Button } from '@/components/ui/button'
import { Package, Plus, Search, MoreHorizontal, Pencil, Trash2, X, Tag, Plug } from 'lucide-react'
import { toast } from 'sonner'

interface Product {
  _id: string
  name: string
  productType?: string
  description?: string
  image?: string
  createdAt?: string
}
interface Price {
  _id: string
  name?: string
  type?: string // 'one_time' | 'recurring'
  amount?: number
  currency?: string
}

const PAGE_SIZE = 24
const money = (n: number | null | undefined, cur = 'USD') =>
  Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: cur || 'USD' })
const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'

function TypeBadge({ type }: { type?: string }) {
  const t = (type || '').toUpperCase()
  const cls =
    t === 'DIGITAL' ? 'bg-blue-50 text-blue-700'
    : t === 'PHYSICAL' ? 'bg-amber-50 text-amber-700'
    : t === 'SERVICE' ? 'bg-emerald-50 text-emerald-700'
    : 'bg-gray-100 text-gray-600'
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize ${cls}`}>{t ? t.toLowerCase() : 'product'}</span>
}

export function ProductsClient() {
  const [products, setProducts] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [notConnected, setNotConnected] = useState(false)
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState<{ mode: 'new' } | { mode: 'edit'; product: Product } | null>(null)
  const [detail, setDetail] = useState<Product | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const searchRef = useRef(search)
  searchRef.current = search

  const load = useCallback(async (q: string, offset = 0, append = false) => {
    if (append) setLoadingMore(true)
    try {
      const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
      if (q) qs.set('search', q)
      const r = await fetch(`/api/products?${qs}`)
      const d = await r.json()
      if (!r.ok) {
        if (d.notConnected) { setNotConnected(true); return }
        throw new Error(d.error || 'Could not load products')
      }
      setNotConnected(false)
      setTotal(Number(d.total || 0))
      setProducts((prev) => (append ? [...prev, ...(d.products || [])] : d.products || []))
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  // Initial load + debounced search.
  useEffect(() => {
    const t = setTimeout(() => load(search), search ? 350 : 0)
    return () => clearTimeout(t)
  }, [search, load])

  // Close any open card menu on outside click.
  useEffect(() => {
    if (!menuFor) return
    const close = () => setMenuFor(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuFor])

  async function remove(p: Product) {
    if (!confirm(`Delete "${p.name}"? This removes it from your CRM catalog.`)) return
    try {
      const r = await fetch(`/api/products/${encodeURIComponent(p._id)}`, { method: 'DELETE' })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Delete failed')
      toast.success('Product deleted')
      setDetail((cur) => (cur?._id === p._id ? null : cur))
      load(searchRef.current)
    } catch (e: unknown) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Package className="h-6 w-6 text-[#1D4ED8]" /> Products
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">Your product catalog, synced from the CRM.</p>
        </div>
        {!notConnected && (
          <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => setModal({ mode: 'new' })}>
            <Plus className="h-4 w-4" /> New product
          </Button>
        )}
      </div>

      {!notConnected && (
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products…"
            className="w-full rounded-lg border border-gray-200 bg-white pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : notConnected ? (
        <div className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center">
          <Plug className="h-8 w-8 text-gray-300 mx-auto" />
          <p className="mt-3 text-sm font-medium text-gray-700">CRM not connected</p>
          <p className="mt-1 text-sm text-gray-500">Connect your CRM to see and manage your product catalog.</p>
          <Link href="/settings/ghl" className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Go to CRM settings
          </Link>
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white px-6 py-12 text-center">
          <Package className="h-8 w-8 text-gray-300 mx-auto" />
          <p className="mt-3 text-sm font-medium text-gray-700">{search ? 'No products match your search' : 'No products yet'}</p>
          <p className="mt-1 text-sm text-gray-500">
            {search ? 'Try a different name.' : 'Create your first product to start invoicing for it.'}
          </p>
          {!search && (
            <Button size="sm" className="mt-4 bg-blue-600 text-white hover:bg-blue-700" onClick={() => setModal({ mode: 'new' })}>
              <Plus className="h-4 w-4" /> New product
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {products.map((p, i) => (
              <motion.div
                key={p._id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(i, 8) * 0.02 }}
                className="relative rounded-xl border border-gray-200 bg-white p-4 hover:border-gray-300 cursor-pointer"
                onClick={() => setDetail(p)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">{p.name}</p>
                    <div className="mt-1"><TypeBadge type={p.productType} /></div>
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === p._id ? null : p._id) }}
                    className="text-gray-400 hover:text-gray-600 p-1 -m-1 rounded"
                    aria-label="Product actions"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </div>
                {p.description && <p className="mt-2 text-xs text-gray-500 line-clamp-2">{p.description}</p>}
                <p className="mt-2 text-xs text-gray-400">Added {fmtDate(p.createdAt)}</p>

                {menuFor === p._id && (
                  <div className="absolute right-3 top-10 z-10 w-36 rounded-lg border border-gray-200 bg-white py-1 shadow-lg" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => { setMenuFor(null); setModal({ mode: 'edit', product: p }) }} className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button onClick={() => { setMenuFor(null); remove(p) }} className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                )}
              </motion.div>
            ))}
          </div>

          {products.length < total && (
            <div className="flex justify-center">
              <Button size="sm" variant="outline" disabled={loadingMore} onClick={() => load(search, products.length, true)}>
                {loadingMore ? 'Loading…' : `Load more (${products.length} of ${total})`}
              </Button>
            </div>
          )}
        </>
      )}

      <AnimatePresence>
        {detail && (
          <DetailDrawer
            key={detail._id}
            product={detail}
            onClose={() => setDetail(null)}
            onEdit={() => { setModal({ mode: 'edit', product: detail }); setDetail(null) }}
            onDelete={() => remove(detail)}
          />
        )}
      </AnimatePresence>

      {modal && (
        <ProductModal
          product={modal.mode === 'edit' ? modal.product : undefined}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(searchRef.current) }}
        />
      )}
    </div>
  )
}

// Right-side drawer with full details + lazily loaded prices.
function DetailDrawer({ product, onClose, onEdit, onDelete }: { product: Product; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const [prices, setPrices] = useState<Price[] | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const r = await fetch(`/api/products/${encodeURIComponent(product._id)}`)
        const d = await r.json()
        if (!r.ok) throw new Error(d.error || 'Could not load prices')
        if (alive) setPrices(d.prices || [])
      } catch {
        if (alive) setPrices([])
      }
    })()
    return () => { alive = false }
  }, [product._id])

  return (
    <motion.div className="fixed inset-0 z-50 flex justify-end bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="h-full w-full max-w-md overflow-y-auto bg-white shadow-2xl"
        initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-lg font-semibold text-gray-900 truncate pr-3">{product.name}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 space-y-5">
          <div className="flex items-center gap-2">
            <TypeBadge type={product.productType} />
            <span className="text-xs text-gray-400">Added {fmtDate(product.createdAt)}</span>
          </div>
          {product.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.image} alt={product.name} className="max-w-full rounded-lg border border-gray-100" />
          )}
          {product.description && <p className="text-sm text-gray-600 whitespace-pre-wrap">{product.description}</p>}

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1.5"><Tag className="h-3.5 w-3.5" /> Prices</p>
            {prices === null ? (
              <p className="mt-2 text-sm text-gray-400">Loading prices…</p>
            ) : prices.length === 0 ? (
              <p className="mt-2 text-sm text-gray-400">No prices set for this product yet.</p>
            ) : (
              <div className="mt-2 divide-y divide-gray-50 rounded-lg border border-gray-100">
                {prices.map((pr) => (
                  <div key={pr._id} className="flex items-center justify-between px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{pr.name || 'Price'}</p>
                      <p className="text-xs text-gray-400 capitalize">{(pr.type || '').replace(/_/g, ' ') || '—'}</p>
                    </div>
                    <p className="text-sm font-semibold text-gray-900">{money(pr.amount, pr.currency || 'USD')}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1" onClick={onEdit}><Pencil className="h-4 w-4" /> Edit</Button>
            <Button variant="destructive" className="flex-1" onClick={onDelete}><Trash2 className="h-4 w-4" /> Delete</Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}

// Create / edit modal (edit when `product` is provided).
function ProductModal({ product, onClose, onSaved }: { product?: Product; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: product?.name || '',
    productType: (product?.productType || 'SERVICE').toUpperCase(),
    description: product?.description || '',
  })
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const r = await fetch(product ? `/api/products/${encodeURIComponent(product._id)}` : '/api/products', {
        method: product ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Save failed')
      toast.success(product ? 'Product updated' : 'Product created')
      onSaved()
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.15 }}
        className="w-full max-w-md rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-5">
          <h2 className="text-lg font-semibold text-gray-900">{product ? 'Edit Product' : 'New Product'}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Type *</label>
            <select
              value={form.productType}
              onChange={(e) => setForm((f) => ({ ...f, productType: e.target.value }))}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="SERVICE">Service</option>
              <option value="PHYSICAL">Physical</option>
              <option value="DIGITAL">Digital</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1 bg-blue-600 text-white hover:bg-blue-700">
              {saving ? 'Saving…' : product ? 'Save changes' : 'Create product'}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  )
}
