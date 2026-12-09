import { CalendarDays, Check, Copy, Eye, LockKeyhole, PackageOpen, Printer, ShieldCheck, WalletCards } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GuestSharePayload } from '../types'
import { copyText, formatCurrency, monthLabel } from '../lib/utils'
import { ThemeToggle } from './ThemeToggle'

interface GuestViewProps {
  payload: GuestSharePayload | null
  initialPeriod?: string
  live?: boolean
  loading?: boolean
  error?: string
  connectionStatus?: string
}

export function GuestView({ payload, initialPeriod, live = false, loading = false, error = '', connectionStatus = '' }: GuestViewProps) {
  const months = useMemo(() => payload ? [...new Set(payload.items.map((item) => item.month))].sort().reverse() : [], [payload])
  const [selectedMonth, setSelectedMonth] = useState(() => initialPeriod || (payload?.period !== 'all' ? payload?.period ?? 'all' : 'all'))
  const [copied, setCopied] = useState(false)
  const appliedLiveDefault = useRef(false)

  useEffect(() => {
    if (!payload) return
    if (initialPeriod && initialPeriod !== 'all') {
      setSelectedMonth(initialPeriod)
      return
    }
    if (!live) {
      if (initialPeriod) setSelectedMonth(initialPeriod)
      return
    }
    if (appliedLiveDefault.current) return
    const updated = new Date(payload.sharedAt)
    const updatedMonth = Number.isNaN(updated.getTime())
      ? ''
      : `${updated.getFullYear()}-${String(updated.getMonth() + 1).padStart(2, '0')}`
    setSelectedMonth(months.includes(updatedMonth) ? updatedMonth : months[0] ?? 'all')
    appliedLiveDefault.current = true
  }, [initialPeriod, live, months, payload])

  if (loading) return <GuestLoading />
  if (!payload) return <InvalidGuestLink message={error} />
  const items = payload.items.filter((item) => selectedMonth === 'all' || item.month === selectedMonth)
  const total = items.reduce((sum, item) => sum + item.amount, 0)
  const paid = items.reduce((sum, item) => sum + item.amountPaid, 0)
  const remaining = Math.max(0, total - paid)
  const completion = total ? Math.min(100, (paid / total) * 100) : 0

  const copySummary = async () => {
    const text = [
      `${payload.personName} — ${selectedMonth === 'all' ? 'Payment summary' : monthLabel(selectedMonth)}`,
      '',
      ...items.map((item, index) => `${index + 1}. ${item.productName} — ${formatCurrency(item.amount)}${item.amountPaid ? ` (paid ${formatCurrency(item.amountPaid)})` : ''}`),
      '',
      `Total due: ${formatCurrency(total)}`,
      `Paid: ${formatCurrency(paid)}`,
      `Remaining: ${formatCurrency(remaining)}`,
    ].join('\n')
    await copyText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2200)
  }

  return (
    <div className="min-h-screen bg-[#f5f6f5] text-slate-900 dark:bg-[#121416] dark:text-slate-100">
      <header className="border-b border-slate-200/90 bg-white/90 backdrop-blur-xl dark:border-[#30353a] dark:bg-[#171a1d]/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-900 text-white"><WalletCards size={23} /></span>
            <div>
              <p className="font-semibold tracking-tight text-slate-950">SPay Tracker</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-500"><Eye size={14} className="text-emerald-600" /> Guest view</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800"><LockKeyhole size={15} /><span className="hidden sm:inline">Read only</span></span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8 lg:py-10">
        <section className="rounded-3xl bg-emerald-950 px-5 py-7 text-white shadow-soft sm:px-8 sm:py-9">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-emerald-200"><ShieldCheck size={16} /> Shared payment summary</p>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{payload.personName}</h1>
              <p className="mt-2 text-base text-emerald-100">{live ? 'Live tracker updated' : 'Snapshot shared'} {new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(payload.sharedAt))}</p>
            </div>
            {months.length > 1 && (
              <label className="sm:w-56">
                <span className="block text-sm font-semibold text-emerald-100">Billing period</span>
                <select className="select-field mt-2 w-full border-white/20 bg-white text-slate-950" value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value)}>
                  <option value="all">All shared months</option>
                  {months.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
                </select>
              </label>
            )}
          </div>
        </section>

        <section className="mt-5 grid gap-4 sm:grid-cols-3">
          <GuestMetric label="Total due" value={formatCurrency(total)} />
          <GuestMetric label="Paid" value={formatCurrency(paid)} tone="green" />
          <GuestMetric label="Remaining" value={formatCurrency(remaining)} />
        </section>

        <section className="card mt-5 overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <p className="eyebrow"><CalendarDays size={14} /> Payment breakdown</p>
              <h2 className="mt-2 text-xl font-semibold text-slate-950">{selectedMonth === 'all' ? 'All shared payments' : monthLabel(selectedMonth)}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="button-secondary" onClick={copySummary}>{copied ? <Check size={17} /> : <Copy size={17} />}{copied ? 'Copied' : 'Copy summary'}</button>
              <button className="button-secondary" onClick={() => window.print()}><Printer size={17} /> Print</button>
            </div>
          </div>

          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="flex items-center justify-between text-sm font-medium text-slate-600">
              <span>Payment progress</span><span>{completion.toFixed(0)}%</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${completion}%` }} /></div>
          </div>

          <div className="divide-y divide-slate-100">
            {items.length ? items.map((item, index) => {
              const status = item.amountPaid >= item.amount - 0.005 ? 'Paid' : item.amountPaid > 0 ? 'Partial' : 'Unpaid'
              return (
                <article key={`${item.month}-${index}`} className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
                  <span className="metric-icon shrink-0 bg-slate-100 text-slate-600"><PackageOpen size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-slate-950">{item.productName}</h3>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-500">
                      <span>{monthLabel(item.month)}</span>
                      {item.installmentTerm && <span>Installment {item.installmentTerm}</span>}
                      {item.dueDate && <span>Due {new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(`${item.dueDate}T00:00:00`))}</span>}
                    </div>
                  </div>
                  <div className="grid min-w-64 grid-cols-3 gap-3 text-right">
                    <SmallValue label="Due" value={formatCurrency(item.amount)} />
                    <SmallValue label="Paid" value={formatCurrency(item.amountPaid)} tone="green" />
                    <div><span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">Status</span><span className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold status-${status.toLowerCase()}`}>{status}</span></div>
                  </div>
                </article>
              )
            }) : <div className="px-6 py-14 text-center text-base text-slate-500">No payment items were included in this snapshot.</div>}
          </div>
        </section>

        <p className="mx-auto mt-6 max-w-2xl text-center text-sm leading-6 text-slate-500">{live ? `This is a read-only live view. Changes appear automatically${connectionStatus === 'SUBSCRIBED' ? ' while connected' : ''}.` : 'This is a read-only snapshot. It does not update automatically. Ask the tracker administrator for a new link when payment details change.'}</p>
      </main>
    </div>
  )
}

function GuestMetric({ label, value, tone }: { label: string; value: string; tone?: 'green' }) {
  return <div className="card p-5"><p className="text-sm font-medium text-slate-500">{label}</p><p className={`mt-2 text-2xl font-semibold tabular-nums ${tone === 'green' ? 'text-emerald-700' : 'text-slate-950'}`}>{value}</p></div>
}

function SmallValue({ label, value, tone }: { label: string; value: string; tone?: 'green' }) {
  return <div><span className="block text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</span><span className={`mt-1 block text-sm font-semibold tabular-nums ${tone === 'green' ? 'text-emerald-700' : 'text-slate-900'}`}>{value}</span></div>
}

function GuestLoading() {
  return <div className="flex min-h-screen items-center justify-center bg-[#f5f6f5] p-5 dark:bg-[#121416]"><div className="card px-7 py-6 text-center text-sm font-semibold text-slate-600">Loading the live payment tracker…</div></div>
}

function InvalidGuestLink({ message }: { message?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f6f5] p-5 dark:bg-[#121416]">
      <div className="card max-w-lg p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600"><LockKeyhole size={24} /></span>
        <h1 className="mt-5 text-2xl font-semibold text-slate-950">This guest link is invalid</h1>
        <p className="mt-2 text-base leading-7 text-slate-500">{message || 'The link may be incomplete or damaged. Ask the tracker administrator to create a new read-only link.'}</p>
      </div>
    </div>
  )
}
