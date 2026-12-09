import * as XLSX from 'xlsx'
import type { GenericSheetPreview, PaymentItem, Person, SpreadsheetRow, TrackerData, WorkbookPreview } from '../types'
import { downloadBlob, getStatus, monthLabel, parseMonth, toIsoDate } from './utils'

const normalize = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const fieldAliases: Record<string, string[]> = {
  personName: ['person', 'person name', 'name', 'payee', 'payee client name', 'client name', 'borrower'],
  productName: ['product', 'product name', 'item', 'item name', 'category description', 'description', 'notes'],
  amount: ['amount', 'amount due', 'price', 'monthly installment', 'installment amount', 'total amount'],
  amountPaid: ['amount paid', 'paid', 'payment received'],
  month: ['month', 'billing month', 'period', 'month period'],
  installmentTerm: ['installment term', 'term', 'installment progress'],
  dueDate: ['due date', 'date due', 'order due date'],
  status: ['status', 'payment status'],
}

const guessMapping = (columns: string[]) => {
  const mapping: Record<string, string> = {}
  for (const [field, aliases] of Object.entries(fieldAliases)) {
    const found = columns.find((column) => aliases.includes(normalize(column)))
    if (found) mapping[field] = found
  }
  return mapping
}

const parseTrackerWorkbook = (workbook: XLSX.WorkBook, fileName: string): WorkbookPreview | null => {
  const result: SpreadsheetRow[] = []
  const monthSheetPattern = /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}$/i

  for (const sheetName of workbook.SheetNames.filter((name) => monthSheetPattern.test(name))) {
    const month = parseMonth(sheetName, '')
    if (!month) continue
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      raw: true,
      defval: null,
    })
    const headerRowIndex = rows.findIndex((row) => row.some((value) => normalize(value) === 'entry'))
    if (headerRowIndex < 0) continue
    const header = rows[headerRowIndex]
    const entryColumn = header.findIndex((value) => normalize(value) === 'entry')
    if (entryColumn < 0) continue

    const people: Array<{ name: string; column: number }> = []
    for (let column = entryColumn + 1; column < header.length; column += 1) {
      const name = String(header[column] ?? '').trim()
      if (!name) break
      people.push({ name, column })
    }

    const paidByPerson: Record<string, number> = {}
    const payeeColumn = header.findIndex((value) => normalize(value) === 'payee')
    const paidColumn = header.findIndex((value, index) => index > payeeColumn && normalize(value) === 'paid')
    if (payeeColumn >= 0 && paidColumn >= 0) {
      for (let index = headerRowIndex + 1; index < rows.length; index += 1) {
        const name = String(rows[index]?.[payeeColumn] ?? '').trim()
        if (!name || normalize(name) === 'total') continue
        const paid = Number(rows[index]?.[paidColumn])
        if (Number.isFinite(paid)) paidByPerson[name] = paid
      }
    }

    for (const person of people) {
      const amounts: Array<{ amount: number; label: string; index: number }> = []
      for (let index = headerRowIndex + 1; index < rows.length; index += 1) {
        const label = String(rows[index]?.[entryColumn] ?? '').trim()
        if (!/^payment\s+\d+/i.test(label)) continue
        const amount = Number(rows[index]?.[person.column])
        if (Number.isFinite(amount) && amount > 0) amounts.push({ amount, label, index })
      }
      let paidRemaining = paidByPerson[person.name] ?? 0
      for (const entry of amounts) {
        const amountPaid = Math.round(Math.min(entry.amount, Math.max(0, paidRemaining)) * 100) / 100
        paidRemaining = Math.round((paidRemaining - amountPaid) * 100) / 100
        result.push({
          personName: person.name,
          productName: `${monthLabel(month)} ${entry.label.toLowerCase()}`,
          amount: entry.amount,
          amountPaid,
          month,
          dueDate: `${month}-${String(Math.min(28, 5 + entry.index - headerRowIndex - 1)).padStart(2, '0')}`,
          notes: `Imported from ${sheetName}`,
        })
      }
    }
  }

  return result.length ? { mode: 'tracker', fileName, rows: result } : null
}

const parseGenericWorkbook = (workbook: XLSX.WorkBook, fileName: string): GenericSheetPreview => {
  type Candidate = { score: number; sheetName: string; headerIndex: number; rows: unknown[][] }
  let best: Candidate | undefined
  for (const sheetName of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      raw: true,
      defval: null,
    })
    const limit = Math.min(30, rows.length)
    for (let headerIndex = 0; headerIndex < limit; headerIndex += 1) {
      const row = rows[headerIndex]
      const normalized = row.map(normalize)
      const score = Object.values(fieldAliases).filter((aliases) => normalized.some((cell) => aliases.includes(cell))).length
      if (!best || score > best.score) best = { score, sheetName, headerIndex, rows }
    }
  }
  if (!best || best.score < 2) throw new Error('No payment table with recognizable columns was found.')
  const rawColumns = best.rows[best.headerIndex].map((value, index) => String(value ?? `Column ${index + 1}`).trim() || `Column ${index + 1}`)
  const seen = new Map<string, number>()
  const columns = rawColumns.map((column) => {
    const count = seen.get(column) ?? 0
    seen.set(column, count + 1)
    return count ? `${column} (${count + 1})` : column
  })
  const rows = best.rows.slice(best.headerIndex + 1)
    .filter((row) => row.some((value) => value !== null && value !== ''))
    .slice(0, 5000)
    .map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index]])))
  return { mode: 'generic', fileName, sheetName: best.sheetName, columns, rows, mapping: guessMapping(columns) }
}

export const inspectWorkbook = async (file: File): Promise<WorkbookPreview> => {
  const bytes = await file.arrayBuffer()
  const workbook = XLSX.read(bytes, { type: 'array', cellDates: true })
  return parseTrackerWorkbook(workbook, file.name) ?? parseGenericWorkbook(workbook, file.name)
}

export const mapGenericRows = (
  preview: GenericSheetPreview,
  mapping: Record<string, string>,
  fallbackMonth: string,
): SpreadsheetRow[] => preview.rows.flatMap((row, index) => {
  const amount = Number(row[mapping.amount])
  const personName = String(row[mapping.personName] ?? '').trim()
  if (!personName || !Number.isFinite(amount) || amount <= 0) return []
  const rawPaid = mapping.amountPaid ? Number(row[mapping.amountPaid]) : 0
  const rawStatus = mapping.status ? normalize(row[mapping.status]) : ''
  const amountPaid = rawStatus === 'paid'
    ? amount
    : Number.isFinite(rawPaid) ? Math.min(amount, Math.max(0, rawPaid)) : 0
  return [{
    personName,
    productName: String(row[mapping.productName] ?? `Imported payment ${index + 1}`).trim() || `Imported payment ${index + 1}`,
    amount,
    amountPaid,
    month: parseMonth(mapping.month ? row[mapping.month] : '', fallbackMonth),
    installmentTerm: mapping.installmentTerm ? String(row[mapping.installmentTerm] ?? '').trim() : undefined,
    dueDate: mapping.dueDate ? toIsoDate(row[mapping.dueDate]) : undefined,
  }]
})

const safeSheetName = (name: string) => name.replace(/[\\/*?:[\]]/g, ' ').slice(0, 31)

export const exportTrackerWorkbook = (data: TrackerData) => {
  const workbook = XLSX.utils.book_new()
  const allRows = data.items.map((item) => {
    const person = data.people.find((candidate) => candidate.id === item.personId)
    return {
      'Payment ID': item.id,
      Month: monthLabel(item.month),
      'Person Name': person?.name ?? 'Unassigned',
      'Product Name': item.productName,
      'Amount Due': item.amount,
      'Amount Paid': item.amountPaid,
      Remaining: Math.max(0, item.amount - item.amountPaid),
      Status: getStatus(item),
      'Installment Term': item.installmentTerm ?? '',
      'Due Date': item.dueDate ?? '',
      Source: item.sourceLabel ?? '',
      Notes: item.notes ?? '',
    }
  })

  const monthlyKeys = [...new Set(data.items.map((item) => item.month))].sort()
  const summaryRows: Record<string, string | number>[] = []
  for (const month of monthlyKeys) {
    const rows = data.items.filter((item) => item.month === month)
    const total = rows.reduce((sum, item) => sum + item.amount, 0)
    const paid = rows.reduce((sum, item) => sum + item.amountPaid, 0)
    summaryRows.push({ Month: monthLabel(month), Payable: total, Paid: paid, Remaining: total - paid, 'Completion %': total ? paid / total : 0 })
  }
  summaryRows.push({
    Month: 'TOTAL',
    Payable: data.items.reduce((sum, item) => sum + item.amount, 0),
    Paid: data.items.reduce((sum, item) => sum + item.amountPaid, 0),
    Remaining: data.items.reduce((sum, item) => sum + item.amount - item.amountPaid, 0),
    'Completion %': data.items.reduce((sum, item) => sum + item.amount, 0)
      ? data.items.reduce((sum, item) => sum + item.amountPaid, 0) / data.items.reduce((sum, item) => sum + item.amount, 0)
      : 0,
  })

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows)
  summarySheet['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }]
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Annual Summary')

  const paymentSheet = XLSX.utils.json_to_sheet(allRows)
  paymentSheet['!cols'] = [
    { wch: 38 }, { wch: 18 }, { wch: 20 }, { wch: 42 }, { wch: 15 }, { wch: 15 },
    { wch: 15 }, { wch: 12 }, { wch: 18 }, { wch: 14 }, { wch: 36 }, { wch: 30 },
  ]
  XLSX.utils.book_append_sheet(workbook, paymentSheet, 'Payments')

  for (const month of monthlyKeys) {
    const rows = allRows.filter((_, index) => data.items[index].month === month)
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), safeSheetName(monthLabel(month)))
  }

  const peopleRows = data.people.map((person: Person) => {
    const items: PaymentItem[] = data.items.filter((item) => item.personId === person.id)
    return {
      Name: person.name,
      'Total Billed': items.reduce((sum, item) => sum + item.amount, 0),
      'Total Paid': items.reduce((sum, item) => sum + item.amountPaid, 0),
      'Total Remaining': items.reduce((sum, item) => sum + item.amount - item.amountPaid, 0),
    }
  })
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(peopleRows), 'People')

  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx', compression: true })
  downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `SPay_Tracker_Backup_${new Date().toISOString().slice(0, 10)}.xlsx`)
}
