import { ArrowRightLeft, Check, Copy, FileSpreadsheet, HandCoins, Image as ImageIcon, PackageOpen, PhilippinePeso, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import type { PaymentItem, PaymentStatus, Person, SourceBatch } from '../types'
import { formatCurrency, getStatus, monthLabel } from '../lib/utils'

interface PersonDrawerProps {
  person?: Person
  people: Person[]
  month: string
  items: PaymentItem[]
  batches: SourceBatch[]
  onClose: () => void
  onUpdatePayment: (itemId: string, status: PaymentStatus, partialAmount?: number) => void
  onDeleteItem: (itemId: string) => void
  onReassignItem: (itemId: string, personId: string) => void
  onViewSource: (batch: SourceBatch) => void
  onCopied: () => void
  onApplyPartialTotal: (amount: number) => void
}

export function PersonDrawer({ person, people, month, items, batches, onClose, onUpdatePayment, onDeleteItem, onReassignItem, onViewSource, onCopied, onApplyPartialTotal }: PersonDrawerProps) {
  const [partialItem, setPartialItem] = useState<string | null>(null)
  const [partialAmount, setPartialAmount] = useState('')
  const [partialTotalOpen, setPartialTotalOpen] = useState(false)
  const [partialTotal, setPartialTotal] = useState('')
  const [movingItem, setMovingItem] = useState<string | null>(null)
  if (!person) return null
  const due = items.reduce((sum, item) => sum + item.amount, 0)
  const paid = items.reduce((sum, item) => sum + item.amountPaid, 0)

  const copySummary = async () => {
    const text = [
      `${person.name} — ${monthLabel(month)}`,
      '',
      ...items.map((item, index) => `${index + 1}. ${item.productName} — ${formatCurrency(item.amount)}`),
      '',
      `Total due: ${formatCurrency(due)}`,
      `Paid: ${formatCurrency(paid)}`,
      `Remaining: ${formatCurrency(Math.max(0, due - paid))}`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = text
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      textarea.remove()
    }
    onCopied()
  }

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm" onMouseDown={onClose}>
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-2xl flex-col bg-slate-50 shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
        <header className="border-b border-slate-200 bg-white px-5 py-5 sm:px-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 font-semibold text-emerald-800">{person.name.slice(0, 2).toUpperCase()}</span>
              <div className="min-w-0">
                <p className="eyebrow">Payment breakdown</p>
                <h2 className="mt-1 truncate text-xl font-semibold tracking-tight text-slate-950">{person.name}</h2>
                <p className="mt-0.5 text-sm text-slate-500">{monthLabel(month)}</p>
              </div>
            </div>
            <button className="icon-button" onClick={onClose} aria-label="Close breakdown"><X size={19} /></button>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3">
            <DrawerMetric label="Total due" value={formatCurrency(due)} />
            <DrawerMetric label="Paid" value={formatCurrency(paid)} tone="green" />
            <DrawerMetric label="Remaining" value={formatCurrency(Math.max(0, due - paid))} />
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button className="button-secondary justify-center" onClick={copySummary}><Copy size={17} /> Copy summary</button>
            <button className="button-primary justify-center" onClick={() => { setPartialTotalOpen((current) => !current); setPartialTotal(String(paid || '')) }}><HandCoins size={17} /> Record partial</button>
          </div>
          {partialTotalOpen && (
            <div className="mt-3 flex flex-col gap-2 rounded-2xl bg-amber-50 p-3 sm:flex-row sm:items-center">
              <label className="text-sm font-medium text-amber-950">Total paid by {person.name}</label>
              <div className="relative flex-1">
                <PhilippinePeso className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-700" size={16} />
                <input className="input-field bg-white pl-8" type="number" min="0" max={due} step="0.01" value={partialTotal} onChange={(event) => setPartialTotal(event.target.value)} onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  const parsed = Number(partialTotal)
                  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= due) {
                    onApplyPartialTotal(parsed)
                    setPartialTotalOpen(false)
                  }
                }} autoFocus />
              </div>
              <button className="button-primary justify-center" onClick={() => {
                const parsed = Number(partialTotal)
                if (Number.isFinite(parsed) && parsed >= 0 && parsed <= due) {
                  onApplyPartialTotal(parsed)
                  setPartialTotalOpen(false)
                }
              }}>Apply</button>
            </div>
          )}
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          {items.length ? (
            <div className="space-y-3">
              {items.map((item) => {
                const status = getStatus(item)
                const source = batches.find((batch) => batch.id === item.sourceBatchId)
                return (
                  <article key={item.id} className="card p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <span className="metric-icon shrink-0 bg-slate-100 text-slate-600"><PackageOpen size={18} /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-semibold leading-snug text-slate-950">{item.productName}</h3>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                              <span className="font-semibold tabular-nums text-slate-900">{formatCurrency(item.amount)}</span>
                              {item.installmentTerm && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">Installment {item.installmentTerm}</span>}
                              {item.dueDate && <span>Due {new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${item.dueDate}T00:00:00`))}</span>}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button className="icon-button text-slate-400 hover:text-emerald-700" onClick={() => setMovingItem(movingItem === item.id ? null : item.id)} aria-label={`Move ${item.productName} to another person`} title="Move to another person"><ArrowRightLeft size={17} /></button>
                            <button className="icon-button text-slate-400 hover:text-rose-600" onClick={() => onDeleteItem(item.id)} aria-label={`Delete ${item.productName}`}><Trash2 size={17} /></button>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">
                          {(['unpaid', 'partial', 'paid'] as PaymentStatus[]).map((option) => (
                            <button
                              key={option}
                              className={`status-button ${status === option ? `status-${option}` : ''}`}
                              onClick={() => {
                                if (option === 'partial') {
                                  setPartialItem(partialItem === item.id ? null : item.id)
                                  setPartialAmount(String(item.amountPaid || ''))
                                } else {
                                  setPartialItem(null)
                                  onUpdatePayment(item.id, option)
                                }
                              }}
                            >
                              {option === 'paid' && status === 'paid' && <Check size={13} />}
                              {option[0].toUpperCase() + option.slice(1)}
                            </button>
                          ))}
                        </div>
                        {partialItem === item.id && (
                          <div className="mt-3 flex gap-2 rounded-xl bg-amber-50 p-2.5">
                            <div className="relative flex-1">
                              <PhilippinePeso className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-700" size={15} />
                              <input className="input-field bg-white pl-8" type="number" min="0" max={item.amount} step="0.01" value={partialAmount} onChange={(event) => setPartialAmount(event.target.value)} autoFocus />
                            </div>
                            <button className="button-primary px-4 py-2.5" onClick={() => {
                              const parsed = Number(partialAmount)
                              if (Number.isFinite(parsed) && parsed >= 0 && parsed <= item.amount) {
                                onUpdatePayment(item.id, 'partial', parsed)
                                setPartialItem(null)
                              }
                            }}>Apply</button>
                          </div>
                        )}

                        {movingItem === item.id && (
                          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                            <label className="field-label text-emerald-800">Move this product to</label>
                            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                              <select className="select-field w-full bg-white" defaultValue="" onChange={(event) => {
                                if (!event.target.value) return
                                setMovingItem(null)
                                onReassignItem(item.id, event.target.value)
                              }} autoFocus>
                                <option value="" disabled>Choose another name</option>
                                {people.filter((candidate) => candidate.id !== person.id).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
                              </select>
                              <button className="button-secondary justify-center py-2.5" onClick={() => setMovingItem(null)}>Cancel</button>
                            </div>
                          </div>
                        )}

                        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                          <span className="inline-flex min-w-0 items-center gap-2 text-xs font-medium text-slate-500">
                            {source?.type === 'screenshot' ? <ImageIcon size={14} className="shrink-0" /> : <FileSpreadsheet size={14} className="shrink-0" />}
                            <span className="truncate">{item.sourceLabel || 'Manual entry'}</span>
                          </span>
                          {source?.imageDataUrl && (
                            <button className="text-button shrink-0" onClick={() => onViewSource(source)}>View source screenshot</button>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="py-16 text-center text-sm text-slate-500">No payment items for this person in {monthLabel(month)}.</div>
          )}
        </div>
      </aside>
    </div>
  )
}

function DrawerMetric({ label, value, tone }: { label: string; value: string; tone?: 'green' }) {
  return (
    <div className="rounded-2xl bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-sm font-semibold tabular-nums ${tone === 'green' ? 'text-emerald-700' : 'text-slate-950'}`}>{value}</p>
    </div>
  )
}
