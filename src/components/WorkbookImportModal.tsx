import { FileSpreadsheet, Import, TableProperties } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { SpreadsheetRow, WorkbookPreview } from '../types'
import { mapGenericRows } from '../lib/excel'
import { currentMonth, formatCurrency, monthLabel } from '../lib/utils'
import { Modal } from './Modal'

interface WorkbookImportModalProps {
  preview: WorkbookPreview | null
  onClose: () => void
  onImport: (rows: SpreadsheetRow[], replace: boolean) => void
}

const mappingFields = [
  ['personName', 'Person name', true],
  ['productName', 'Product or description', false],
  ['amount', 'Amount due', true],
  ['amountPaid', 'Amount paid', false],
  ['status', 'Payment status', false],
  ['month', 'Billing month', false],
  ['installmentTerm', 'Installment term', false],
  ['dueDate', 'Due date', false],
] as const

export function WorkbookImportModal({ preview, onClose, onImport }: WorkbookImportModalProps) {
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [fallbackMonth, setFallbackMonth] = useState(currentMonth())
  const [replace, setReplace] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (preview?.mode === 'generic') setMapping(preview.mapping)
    setError('')
  }, [preview])

  const rows = useMemo(() => {
    if (!preview) return []
    return preview.mode === 'tracker' ? preview.rows : mapGenericRows(preview, mapping, fallbackMonth)
  }, [preview, mapping, fallbackMonth])

  const total = rows.reduce((sum, row) => sum + row.amount, 0)
  const confirm = () => {
    if (!preview) return
    if (preview.mode === 'generic' && (!mapping.personName || !mapping.amount)) {
      return setError('Map the person name and amount due columns before importing.')
    }
    if (!rows.length) return setError('No valid payment rows were found with this mapping.')
    onImport(rows, replace)
  }

  return (
    <Modal open={Boolean(preview)} title="Import payment workbook" description={preview?.fileName} onClose={onClose} size="lg">
      {preview && (
        <div className="space-y-5">
          {preview.mode === 'tracker' ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex gap-3">
                <span className="metric-icon shrink-0 bg-white text-emerald-700"><FileSpreadsheet size={19} /></span>
                <div>
                  <h3 className="font-semibold text-emerald-950">Existing tracker layout recognized</h3>
                  <p className="mt-1 text-sm leading-6 text-emerald-800">Monthly person columns, item amounts, and paid totals were mapped automatically. Review the totals below before importing.</p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-950"><TableProperties size={17} className="text-emerald-700" /> Map columns from “{preview.sheetName}”</div>
              <p className="mt-1 text-sm text-slate-500">Required fields are marked. Unused fields can stay blank.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {mappingFields.map(([field, label, required]) => (
                  <label key={field}>
                    <span className="field-label">{label}{required && <span className="text-rose-600"> *</span>}</span>
                    <select className="select-field mt-1 w-full" value={mapping[field] ?? ''} onChange={(event) => setMapping((current) => ({ ...current, [field]: event.target.value }))}>
                      <option value="">Not mapped</option>
                      {preview.columns.map((column) => <option key={column} value={column}>{column}</option>)}
                    </select>
                  </label>
                ))}
                {!mapping.month && (
                  <label>
                    <span className="field-label">Fallback billing month</span>
                    <input className="input-field mt-1" type="month" value={fallbackMonth} onChange={(event) => setFallbackMonth(event.target.value)} />
                  </label>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Summary label="Valid rows" value={String(rows.length)} />
            <Summary label="Total payable" value={formatCurrency(total)} />
            <Summary label="Months found" value={String(new Set(rows.map((row) => row.month)).size)} />
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900">Import preview</div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-400">
                  <tr><th className="px-4 py-3">Person</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Month</th><th className="px-4 py-3 text-right">Amount</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.slice(0, 5).map((row, index) => (
                    <tr key={`${row.personName}-${index}`}>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">{row.personName}</td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-600">{row.productName}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500">{monthLabel(row.month)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{formatCurrency(row.amount)}</td>
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">Map columns to preview valid payment rows.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 p-4">
            <input className="mt-1 h-4 w-4 accent-emerald-700" type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} />
            <span>
              <span className="block text-sm font-semibold text-slate-900">Replace current tracker data</span>
              <span className="mt-1 block text-sm text-slate-500">Leave this off to append the imported rows to existing payments.</span>
            </span>
          </label>

          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button className="button-secondary justify-center" onClick={onClose}>Cancel</button>
            <button className="button-primary justify-center" onClick={confirm}><Import size={17} /> Import {rows.length || ''} rows</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums text-slate-950">{value}</p></div>
}
