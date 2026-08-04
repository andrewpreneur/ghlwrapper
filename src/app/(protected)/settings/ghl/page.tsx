'use client'
import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { RefreshCw, Link2, Link2Off, CheckCircle2, XCircle, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'

interface GHLStatus {
  connected: boolean
  status: string
  locationId: string | null
  lastSync: string | null
  profile: Record<string, string> | null
  clinicName?: string | null
}

export default function GHLSettingsPage() {
  const [token, setToken] = useState('')
  const [locationId, setLocationId] = useState('')
  const [status, setStatus] = useState<GHLStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [diagnosing, setDiagnosing] = useState(false)
  const [diagnosis, setDiagnosis] = useState<{
    read: { ok: boolean; detail: string }
    write: { ok: boolean; status?: number; detail: string }
    verdict: string
  } | null>(null)

  useEffect(() => {
    fetchStatus()
  }, [])

  async function fetchStatus() {
    try {
      const res = await fetch('/api/ghl/status')
      const data = await res.json()
      setStatus(data)
      if (data.locationId) setLocationId(data.locationId)
    } catch {}
  }

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch('/api/ghl/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, locationId, action: 'connect' }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      toast.success('CRM connected successfully!')
      setToken('')
      fetchStatus()
    } catch (e: unknown) {
      toast.error((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  async function handleDisconnect() {
    if (!confirm('This will disable scheduling, payments, and contact sync. Continue?')) return
    try {
      const res = await fetch('/api/ghl/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect' }),
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      toast.success('CRM disconnected')
      fetchStatus()
    } catch (e: unknown) {
      toast.error((e as Error).message)
    }
  }

  async function handleDiagnose() {
    setDiagnosing(true)
    setDiagnosis(null)
    try {
      const res = await fetch('/api/ghl/diagnose')
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setDiagnosis(data)
    } catch (e: unknown) {
      toast.error((e as Error).message || 'Diagnostics failed')
    } finally {
      setDiagnosing(false)
    }
  }

  const isConnected = status?.connected

  return (
    <div className="p-6 max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">CRM Integration</h1>
        <p className="text-sm text-gray-500 mt-1">Connect your CRM account to sync contacts, appointments, and enable communications.</p>
        {status?.clinicName && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-gray-100 border border-gray-300 px-3 py-1.5 text-sm text-gray-800">
            <Link2 className="h-4 w-4" /> Configuring CRM for <strong>{status.clinicName}</strong>
          </p>
        )}
      </div>

      {/* Status Card */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center gap-4">
            {isConnected ? (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
                <CheckCircle2 className="h-6 w-6 text-green-600" />
              </div>
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100">
                <XCircle className="h-6 w-6 text-gray-400" />
              </div>
            )}
            <div>
              <p className="font-semibold text-gray-900">
                {isConnected ? 'Connected to CRM' : 'Not connected'}
              </p>
              {isConnected && status?.locationId && (
                <p className="text-sm text-gray-500">Location ID: {status.locationId}</p>
              )}
              {status?.lastSync && (
                <p className="text-xs text-gray-400 mt-0.5">Last sync: {new Date(status.lastSync).toLocaleString()}</p>
              )}
            </div>
            <div className="ml-auto">
              <Badge variant={isConnected ? 'success' : 'secondary'}>
                {isConnected ? 'Active' : 'Disconnected'}
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Connect Form */}
      {!isConnected && (
        <Card>
          <CardHeader>
            <CardTitle>Connect CRM</CardTitle>
            <CardDescription>
              Enter your CRM Private Integration Token and Location ID. Find these in Settings → Private Integrations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleConnect} className="space-y-4">
              <div>
                <Label>Location ID *</Label>
                <Input
                  required
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  placeholder="Enter your CRM Location ID"
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Private Integration Token *</Label>
                <Input
                  required
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="pit_xxxxxxxxxxxxxxxxxxxx"
                  className="mt-1"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Token is encrypted before storage. Never shared.
                </p>
              </div>
              <Button type="submit" disabled={loading}>
                <Link2 className="h-4 w-4" />
                {loading ? 'Connecting...' : 'Connect CRM'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Actions when connected */}
      {isConnected && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Sync Data</CardTitle>
              <CardDescription>Contacts and appointments sync from the CRM automatically</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-start gap-3 p-3 rounded-lg bg-gray-50">
                <RefreshCw className="h-4 w-4 text-gray-400 mt-0.5 shrink-0" />
                <p className="text-sm text-gray-600">
                  Contacts and appointments now sync in the background every time the app is opened —
                  no manual sync needed. New records appear on their own.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Connection Diagnostics</CardTitle>
              <CardDescription>
                Test whether the CRM accepts both reads and writes. If pushing to the CRM (new
                contacts, booking) isn’t working, run this to find out why.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button variant="outline" size="sm" onClick={handleDiagnose} disabled={diagnosing}>
                <RefreshCw className={`h-4 w-4 ${diagnosing ? 'animate-spin' : ''}`} />
                {diagnosing ? 'Testing…' : 'Run diagnostics'}
              </Button>
              {diagnosis && (
                <div className="space-y-2">
                  <div className={`flex items-start gap-2 rounded-lg p-3 text-sm ${diagnosis.read.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
                    {diagnosis.read.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <XCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                    <span><span className="font-semibold">Read (pull):</span> {diagnosis.read.detail}</span>
                  </div>
                  <div className={`flex items-start gap-2 rounded-lg p-3 text-sm ${diagnosis.write.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
                    {diagnosis.write.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <XCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                    <span><span className="font-semibold">Write (push):</span> {diagnosis.write.detail}</span>
                  </div>
                  <div className="flex items-start gap-2 rounded-lg bg-gray-100 p-3 text-sm text-gray-900">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{diagnosis.verdict}</span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Webhook Setup</CardTitle>
              <CardDescription>Configure this URL in your CRM to receive real-time updates</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2 p-3 bg-gray-900 rounded-lg">
                <code className="text-sm text-green-400 flex-1 break-all">
                  {typeof window !== 'undefined' ? window.location.origin : ''}/api/ghl/webhook
                </code>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                In your CRM → Settings → Integrations → Webhooks, add this URL to receive appointment and contact updates in real-time.
              </p>
            </CardContent>
          </Card>

          <Card className="border-red-200">
            <CardHeader>
              <CardTitle className="text-red-700">Disconnect</CardTitle>
              <CardDescription>Remove CRM integration. This will disable all syncing and communications.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="destructive" onClick={handleDisconnect}>
                <Link2Off className="h-4 w-4" />
                Disconnect CRM
              </Button>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
