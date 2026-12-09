import { CalendarDays, Check, ChevronRight, CircleDollarSign, Clock3, PhilippinePeso, UsersRound, WalletCards } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PaymentItem, PaymentStatus, Person } from '../types'
import { formatCurrency, getStatus, monthLabel } from '../lib/utils'

interface DashboardProps {
  people: Person[]
  items: PaymentItem[]
  selectedMonth: string
  onSelectMonth: (month: string) => void
  onOpenPerson: (personId: string) => void
  onSetPersonStatus: (personId: string, status: PaymentStatus, partialAmount?: number) => void
}

const monthKeysForYear = (year: number) => Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`)

export function Dashboard({ people, items, selectedMonth, onSelectMonth, onOpenPerson, onSetPersonStatus }: DashboardProps) {
  const year = Number(selectedMonth.slice(0, 4)) || new Date().getFullYear()
  const [partialFor, setPartialFor] = useState<string | null>(null)
  const [partialAmount, setPartialAmount] = useState('')
  const yearItems = useMemo(() => items.filter((item) => item.month.startsWith(`${year}-`)), [items, year])
  const monthItems = useMemo(() => items.filter((item) => item.month === selectedMonth), [items, selectedMonth])
  const total = yearItems.reduce((sum, item) => sum + item.amount, 0)
  const paid = yearItems.reduce((sum, item) => sum + item.amountPaid, 0)
  const remaining = Math.max(0, total - paid)
  const completion = total ? Math.min(100, (paid / total) * 100) : 0

  const personRows = people.map((person) => {
    const personItems = monthItems.filter((item) => item.personId === person.id)
    const due = personItems.reduce((sum, item) => sum + item.amount, 0)
    const personPaid = personItems.reduce((sum, item) => sum + item.amountPaid, 0)
    const status: PaymentStatus = due === 0 ? 'unpaid' : personPaid >= due - 0.005 ? 'paid' : personPaid > 0 ? 'partial' : 'unpaid'
    return { person, items: personItems, due, paid: personPaid, balance: Math.max(0, due - personPaid), status }
  }).filter((row) => row.items.length > 0)

  const monthSummaries = monthKeysForYear(year).map((month) => {
    const rows = items.filter((item) => item.month === month)
    const due = rows.reduce((sum, item) => sum + item.amount, 0)
    const collected = rows.reduce((sum, item) => sum + item.amountPaid, 0)
    return { month, due, collected, completion: due ? collected / due : 0 }
  })

  const handlePartial = (personId: string, due: number) => {
    const parsed = Number(partialAmount)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > due) return
    onSetPersonStatus(personId, 'partial', parsed)
    setPartialFor(null)
    setPartialAmount('')
  }

  return (
    <div className="space-y-5">
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard icon={<WalletCards size={20} />} label={`${year} payables`} value={formatCurrency(total)} helper={`${yearItems.length} item${yearItems.length === 1 ? '' : 's'}`} tone="forest" />
        <MetricCard icon={<Check size={20} />} label="Collected" value={formatCurrency(paid)} helper={`${completion.toFixed(1)}% complete`} tone="emerald" />
        <MetricCard icon={<Clock3 size={20} />} label="Remaining" value={formatCurrency(remaining)} helper={remaining ? 'Still to collect' : 'All settled'} tone="amber" />
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="metric-icon bg-emerald-50 text-emerald-700"><CircleDollarSign size={20} /></span>
            <span className="text-2xl font-semibold tabular-nums text-slate-950">{completion.toFixed(0)}%</span>
          </div>
          <p className="mt-5 text-sm font-medium text-slate-600">Annual completion</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${completion}%` }} />
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1fr_0.46fr]">
        <div className="card overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <div className="eyebrow"><CalendarDays size={14} /> Monthly tracker</div>
              <h2 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">{monthLabel(selectedMonth)}</h2>
            </div>
            <label className="relative">
              <span className="sr-only">Choose year</span>
              <select className="select-field min-w-32" value={year} onChange={(event) => onSelectMonth(`${event.target.value}-${selectedMonth.slice(5)}`)}>
                {[2026, 2027, 2028, 2029, 2030].map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
          </div>

          <div className="scrollbar-none flex gap-2 overflow-x-auto border-b border-slate-200 px-5 py-3 sm:px-6">
            {monthKeysForYear(year).map((month) => (
              <button
                key={month}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-sm font-medium transition ${selectedMonth === month ? 'bg-emerald-900 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
                onClick={() => onSelectMonth(month)}
              >
                {new Intl.DateTimeFormat('en-PH', { month: 'short' }).format(new Date(`${month}-01T00:00:00`))}
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-100">
            {personRows.length ? personRows.map((row) => {
              const personCompletion = row.due ? Math.min(100, (row.paid / row.due) * 100) : 0
              const visual = row.status === 'paid'
                ? { row: 'border-l-4 border-emerald-500 bg-emerald-50/55 dark:bg-[#17251f]', bar: 'bg-emerald-500', label: 'Paid in full', text: 'text-emerald-700 dark:text-emerald-300' }
                : row.status === 'partial'
                  ? { row: 'border-l-4 border-amber-400 bg-amber-50/55 dark:bg-[#292317]', bar: 'bg-amber-400', label: `${personCompletion.toFixed(0)}% paid`, text: 'text-amber-700 dark:text-amber-300' }
                  : { row: 'border-l-4 border-slate-300 bg-white dark:border-[#464d54] dark:bg-[#1b1f22]', bar: 'bg-slate-300 dark:bg-slate-600', label: 'Awaiting payment', text: 'text-slate-500 dark:text-slate-400' }
              return (
              <div key={row.person.id} className={`px-5 py-5 transition-colors sm:px-6 ${visual.row}`}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                  <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onOpenPerson(row.person.id)}>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                      {row.person.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-950">{row.person.name}</span>
                      <span className="mt-0.5 block text-sm text-slate-500">{row.items.length} payment item{row.items.length === 1 ? '' : 's'}</span>
                    </span>
                  </button>

                  <button className="grid grid-cols-3 gap-4 text-left lg:min-w-[360px]" onClick={() => onOpenPerson(row.person.id)}>
                    <Value label="Due" value={formatCurrency(row.due)} />
                    <Value label="Paid" value={formatCurrency(row.paid)} tone="green" />
                    <Value label="Balance" value={formatCurrency(row.balance)} />
                  </button>

                  <div className="flex items-center gap-2 lg:justify-end">
                    {(['unpaid', 'partial', 'paid'] as PaymentStatus[]).map((status) => (
                      <button
                        key={status}
                        className={`status-button ${row.status === status ? `status-${status}` : ''}`}
                        onClick={() => {
                          if (status === 'partial') {
                            setPartialFor(partialFor === row.person.id ? null : row.person.id)
                            setPartialAmount(String(row.paid || ''))
                          } else {
                            setPartialFor(null)
                            onSetPersonStatus(row.person.id, status)
                          }
                        }}
                      >
                        {status[0].toUpperCase() + status.slice(1)}
                      </button>
                    ))}
                    <button className="icon-button ml-auto lg:ml-1" onClick={() => onOpenPerson(row.person.id)} aria-label={`View ${row.person.name} breakdown`}>
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </div>
                <button className="mt-4 flex w-full items-center gap-3 text-left sm:pl-14" onClick={() => onOpenPerson(row.person.id)} aria-label={`Open ${row.person.name} payment breakdown, ${visual.label}`}>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/80 ring-1 ring-slate-200/70 dark:bg-[#30353a] dark:ring-[#464d54]">
                    <span className={`block h-full rounded-full transition-all ${visual.bar}`} style={{ width: `${personCompletion}%` }} />
                  </span>
                  <span className={`min-w-24 text-right text-xs font-semibold ${visual.text}`}>{visual.label}</span>
                </button>
                {partialFor === row.person.id && (
                  <div className="mt-4 flex flex-col gap-2 rounded-2xl bg-amber-50 p-3 sm:ml-14 sm:flex-row sm:items-center dark:bg-[#292317]">
                    <label className="text-sm font-medium text-amber-950 dark:text-amber-200">Amount paid</label>
                    <div className="relative flex-1 sm:max-w-56">
                      <PhilippinePeso className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-700" size={16} />
                      <input className="input-field bg-white pl-8" type="number" min="0" max={row.due} step="0.01" value={partialAmount} onChange={(event) => setPartialAmount(event.target.value)} autoFocus />
                    </div>
                    <button className="button-primary py-2.5" onClick={() => handlePartial(row.person.id, row.due)}>Apply partial payment</button>
                  </div>
                )}
              </div>
              )
            }) : (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <span className="metric-icon mb-4 bg-slate-100 text-slate-500"><UsersRound size={22} /></span>
                <h3 className="font-semibold text-slate-900">No payments for this month</h3>
                <p className="mt-1 max-w-sm text-sm text-slate-500">Add a payment or import a screenshot to start tracking {monthLabel(selectedMonth)}.</p>
              </div>
            )}
          </div>
        </div>

        <aside className="card p-5 sm:p-6">
          <div className="eyebrow"><CalendarDays size={14} /> Year at a glance</div>
          <h2 className="mt-2 text-lg font-semibold text-slate-950">Monthly progress</h2>
          <div className="mt-5 space-y-4">
            {monthSummaries.map((summary) => (
              <button key={summary.month} className="group grid w-full grid-cols-[38px_1fr_auto] items-center gap-3 text-left" onClick={() => onSelectMonth(summary.month)}>
                <span className={`text-sm font-medium ${summary.month === selectedMonth ? 'text-emerald-800' : 'text-slate-500'}`}>
                  {new Intl.DateTimeFormat('en-PH', { month: 'short' }).format(new Date(`${summary.month}-01T00:00:00`))}
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <span className="block h-full rounded-full bg-emerald-500 transition-all group-hover:bg-emerald-600" style={{ width: `${summary.completion * 100}%` }} />
                </span>
                <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-500">{Math.round(summary.completion * 100)}%</span>
              </button>
            ))}
          </div>
          <div className="mt-6 rounded-2xl bg-emerald-950 p-4 text-white">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-emerald-200">Selected month</p>
            <p className="mt-2 font-semibold">{monthLabel(selectedMonth)}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-white">{formatCurrency(monthItems.reduce((sum, item) => sum + item.amount, 0))}</p>
            <p className="mt-1 text-sm text-emerald-100">Total due across {personRows.length} name{personRows.length === 1 ? '' : 's'}.</p>
          </div>
        </aside>
      </section>
    </div>
  )
}

function MetricCard({ icon, label, value, helper, tone }: { icon: React.ReactNode; label: string; value: string; helper: string; tone: 'forest' | 'emerald' | 'amber' }) {
  const toneClass = {
    forest: 'bg-emerald-950 text-white',
    emerald: 'bg-white text-slate-950',
    amber: 'bg-white text-slate-950',
  }[tone]
  const iconClass = tone === 'forest' ? 'bg-white/10 text-emerald-100' : tone === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
  return (
    <div className={`card p-5 ${toneClass}`}>
      <span className={`metric-icon ${iconClass}`}>{icon}</span>
      <p className={`mt-5 text-sm font-medium ${tone === 'forest' ? 'text-emerald-100' : 'text-slate-600'}`}>{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      <p className={`mt-2 text-xs ${tone === 'forest' ? 'text-emerald-200' : 'text-slate-400'}`}>{helper}</p>
    </div>
  )
}

function Value({ label, value, tone }: { label: string; value: string; tone?: 'green' }) {
  return (
    <span>
      <span className="block text-xs font-medium uppercase tracking-wide text-slate-400">{label}</span>
      <span className={`mt-1 block text-sm font-semibold tabular-nums ${tone === 'green' ? 'text-emerald-700' : 'text-slate-900'}`}>{value}</span>
    </span>
  )
}
