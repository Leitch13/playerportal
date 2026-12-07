'use client'

import { useState, useEffect } from 'react'

interface ConnectStatus {
  connected: boolean
  charges_enabled?: boolean
  payouts_enabled?: boolean
  details_submitted?: boolean
  business_name?: string
}

export default function StripeSetup() {
  const [connectStatus, setConnectStatus] = useState<ConnectStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)
  // Email the Standard account is registered under — shown after "Open my
  // Stripe Dashboard" so the owner knows which login Stripe wants.
  const [stripeLoginEmail, setStripeLoginEmail] = useState<string | null>(null)

  useEffect(() => {
    fetchConnectStatus()
  }, [])

  async function fetchConnectStatus() {
    try {
      const res = await fetch('/api/stripe/connect/status')
      const data = await res.json()
      setConnectStatus(data)
    } catch {
      setConnectStatus({ connected: false })
    } finally {
      setLoading(false)
    }
  }

  async function startConnect() {
    setConnecting(true)
    setConnectError(null)
    try {
      const res = await fetch('/api/stripe/connect', { method: 'POST' })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
        return
      }
      // 409 = stale account, auto-cleared by API → tell user to click again
      if (res.status === 409) {
        setConnectError(data.error || 'Stripe account was stale — cleared. Please click Connect with Stripe again.')
        // Auto-refresh status so they see the cleared state
        await fetchConnectStatus()
      } else if (res.status === 403) {
        setConnectError('Only admins can connect Stripe. Make sure you are signed in as an admin.')
      } else {
        setConnectError(data.error || `Unexpected response (status ${res.status}). Try refreshing the page.`)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Network error'
      setConnectError(`Couldn't reach the server: ${message}. Check your internet and try again.`)
    } finally {
      setConnecting(false)
    }
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-4">
        <div className="h-6 bg-white/[0.06] rounded w-48" />
        <div className="h-32 rounded-3xl border border-[#243652] bg-[#132238]" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Stripe Connect Status */}
      <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-4">
        <h3 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Stripe Connect</h3>

        {connectStatus?.connected ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              <span className="text-sm font-semibold text-emerald-300">Connected</span>
              {connectStatus.business_name && (
                <span className="text-sm text-[#a9b6ca]">
                  — {connectStatus.business_name}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <StatusBadge
                label="Charges"
                ok={connectStatus.charges_enabled}
              />
              <StatusBadge
                label="Payouts"
                ok={connectStatus.payouts_enabled}
              />
              <StatusBadge
                label="Details submitted"
                ok={connectStatus.details_submitted}
              />
            </div>
            {!connectStatus.details_submitted && (
              <button
                onClick={startConnect}
                disabled={connecting}
                className="inline-flex h-[42px] items-center justify-center rounded-[11px] bg-[#4ecde6] px-[18px] text-sm font-semibold text-[#04141a] transition-colors hover:bg-[#8fe3f2] disabled:opacity-50"
              >
                {connecting ? 'Redirecting...' : 'Complete Onboarding'}
              </button>
            )}
            {connectError && (
              <div className="mt-3 p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
                <p className="font-semibold">Connection failed</p>
                <p className="mt-1 text-xs">{connectError}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-white/30" />
              <span className="text-sm font-medium text-[#a9b6ca]">Not connected</span>
            </div>
            <p className="text-sm text-[#a9b6ca]">
              Connect your Stripe account to start accepting payments from parents.
            </p>
            <button
              onClick={startConnect}
              disabled={connecting}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#635BFF] text-white hover:opacity-90 disabled:opacity-50 transition-all"
            >
              {connecting ? 'Setting up...' : 'Connect with Stripe'}
            </button>
            {connectError && (
              <div className="mt-3 p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
                <p className="font-semibold">Connection failed</p>
                <p className="mt-1 text-xs">{connectError}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Connected account — manage on Stripe */}
      {connectStatus?.connected && (
        <div className="relative overflow-hidden rounded-3xl border border-[#243652] bg-gradient-to-b from-[#132238] to-[#0d1726] p-5 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.9)] sm:p-7 space-y-3">
          <h3 className="font-display text-xl font-extrabold tracking-[-0.01em] text-white">Your Stripe Account</h3>
          <p className="text-sm text-[#a9b6ca]">
            Manage your business details, bank account, and payouts directly in your Stripe dashboard.
          </p>
          <button
            onClick={async () => {
              // Standard accounts (every academy) have their own Stripe login —
              // the route sends us to dashboard.stripe.com and tells us which
              // email the account is registered under, so the owner isn't left
              // guessing at a login screen. Previously this silently did nothing.
              let url = 'https://dashboard.stripe.com'
              try {
                const res = await fetch('/api/stripe/connect/dashboard', { method: 'POST' })
                const data = await res.json()
                if (data.url) url = data.url
                if (data.loginEmail) setStripeLoginEmail(data.loginEmail)
              } catch {
                /* fall through to the plain dashboard URL */
              }
              window.open(url, '_blank', 'noopener')
            }}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#635BFF] text-white hover:opacity-90 transition-all inline-flex items-center gap-2"
          >
            Open my Stripe Dashboard
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </button>
          <p className="text-xs text-[#a9b6ca]">
            Stripe will ask you to log in{stripeLoginEmail ? <> — your account is registered under <span className="font-semibold text-white">{stripeLoginEmail}</span></> : ''}. Never set a password? Use <span className="font-semibold">Forgot password</span> on that email.
          </p>
        </div>
      )}
    </div>
  )
}

function StatusBadge({ label, ok }: { label: string; ok?: boolean }) {
  return (
    <div
      className={`flex items-center gap-2 px-3 py-2 rounded-[11px] text-sm ${
        ok
          ? 'bg-emerald-500/[0.08] text-emerald-200 border border-emerald-500/25'
          : 'bg-red-500/[0.08] text-red-200 border border-red-500/25'
      }`}
    >
      <span className={`w-2 h-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-red-400'}`} />
      <span className="font-medium">{label}</span>
    </div>
  )
}
