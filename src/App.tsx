import { Camera, Cloud, CloudOff, Download, FileUp, LayoutDashboard, LoaderCircle, LogOut, Plus, ReceiptText, ScanLine, Share2, ShieldCheck, UserPlus, WalletCards } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Dashboard } from './components/Dashboard'
import { Modal } from './components/Modal'
import { PersonDrawer } from './components/PersonDrawer'
import { GuestView } from './components/GuestView'
import { LiveGuestView } from './components/LiveGuestView'
import { ShareModal } from './components/ShareModal'
import { SupabaseAuthGate } from './components/SupabaseAuthGate'
import { ItemScanner } from './components/ItemScanner'
import { ScreenshotImporter } from './components/ScreenshotImporter'
import { WorkbookImportModal } from './components/WorkbookImportModal'
import { ThemeToggle } from './components/ThemeToggle'
import { exportTrackerWorkbook, inspectWorkbook } from './lib/excel'
import { loadTrackerData, saveTrackerData } from './lib/storage'
import { decodeGuestPayload } from './lib/share'
import { createShareToken, ensureShareTokens, fetchAdminTracker, mergeLocalScreenshotData, supabaseConfigured, syncTrackerSnapshot } from './lib/supabase'
import { clampMoney, makeId, monthLabel } from './lib/utils'
import type { CloudSyncStatus, PaymentItem, PaymentStatus, Person, ScannerRow, ScannerSource, ScreenshotDraft, SourceBatch, SpreadsheetRow, TrackerData, WorkbookPreview } from './types'

type View = 'dashboard' | 'scanner' | 'importer'

const initialPayment = (month: string) => ({ personId: '', productName: '', amount: '', month, installmentTerm: '', dueDate: '', notes: '' })

interface AdminAppProps {
  cloudEmail?: string
  onSignOut?: () => Promise<void>
}

function AdminApp({ cloudEmail, onSignOut }: AdminAppProps) {
  const [data, setData] = useState<TrackerData>(() => ensureShareTokens(loadTrackerData()))
  const [view, setView] = useState<View>('dashboard')
  const [selectedMonth, setSelectedMonth] = useState(() => loadTrackerData().items.some((item) => item.month === '2026-12') ? '2026-12' : new Date().toISOString().slice(0, 7))
  const [drawerPersonId, setDrawerPersonId] = useState<string | null>(null)
  const [sourceBatch, setSourceBatch] = useState<SourceBatch | null>(null)
  const [workbookPreview, setWorkbookPreview] = useState<WorkbookPreview | null>(null)
  const [importingWorkbook, setImportingWorkbook] = useState(false)
  const [addNameOpen, setAddNameOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [payment, setPayment] = useState(() => initialPayment(selectedMonth))
  const [toast, setToast] = useState('')
  const [storageError, setStorageError] = useState('')
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(cloudEmail ? 'loading' : 'local')
  const [cloudError, setCloudError] = useState('')
  const [cloudReady, setCloudReady] = useState(!cloudEmail)
  const workbookInputRef = useRef<HTMLInputElement>(null)
  const cloudSyncTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!cloudEmail) return
    let active = true
    const loadCloudData = async () => {
      setCloudStatus('loading')
      setCloudError('')
      try {
        const local = ensureShareTokens(loadTrackerData())
        const remote = await fetchAdminTracker()
        const remoteHasRecords = remote.people.length > 0 || remote.items.length > 0 || remote.batches.length > 0
        const localHasRecords = local.people.length > 0 || local.items.length > 0 || local.batches.length > 0
        let next = remoteHasRecords ? mergeLocalScreenshotData(remote, local) : local
        if (!remoteHasRecords && localHasRecords) await syncTrackerSnapshot(local)
        if (!remoteHasRecords && !localHasRecords) next = remote
        if (!active) return
        setData(next)
        saveTrackerData(next)
        setCloudStatus('synced')
      } catch (error) {
        if (!active) return
        setCloudStatus('error')
        setCloudError(error instanceof Error ? error.message : 'The Supabase tracker could not be loaded.')
      } finally {
        if (active) setCloudReady(true)
      }
    }
    void loadCloudData()
    return () => {
      active = false
    }
  }, [cloudEmail])

  useEffect(() => {
    try {
      saveTrackerData(data)
      setStorageError('')
    } catch (error) {
      setStorageError(error instanceof DOMException && error.name === 'QuotaExceededError'
        ? 'Browser storage is full. Export a backup and remove older screenshot batches.'
        : 'Changes could not be saved in this browser.')
    }

    if (!cloudEmail || !cloudReady) return
    if (cloudSyncTimerRef.current) window.clearTimeout(cloudSyncTimerRef.current)
    setCloudStatus('syncing')
    cloudSyncTimerRef.current = window.setTimeout(() => {
      void syncTrackerSnapshot(data)
        .then(() => {
          setCloudStatus('synced')
          setCloudError('')
        })
        .catch((error) => {
          setCloudStatus('error')
          setCloudError(error instanceof Error ? error.message : 'Changes are saved locally but cloud sync failed.')
        })
    }, 500)
    return () => {
      if (cloudSyncTimerRef.current) window.clearTimeout(cloudSyncTimerRef.current)
    }
  }, [cloudEmail, cloudReady, data])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  const updateData = (recipe: (current: TrackerData) => TrackerData) => {
    setData((current) => ({ ...recipe(current), updatedAt: new Date().toISOString() }))
  }

  const addPerson = (rawName: string): Person | undefined => {
    const name = rawName.trim()
    if (!name || data.people.some((person) => person.name.toLowerCase() === name.toLowerCase())) return undefined
    const person: Person = { id: makeId('person'), name, shareToken: createShareToken(), createdAt: new Date().toISOString() }
    updateData((current) => ({ ...current, people: [...current.people, person] }))
    return person
  }

  const saveNewName = () => {
    const person = addPerson(newName)
    if (!person) return setToast('Enter a unique name.')
    setNewName('')
    setAddNameOpen(false)
    setToast(`${person.name} was added.`)
  }

  const setPersonStatus = (personId: string, status: PaymentStatus, partialAmount?: number) => {
    updateData((current) => {
      let remaining = status === 'partial' ? clampMoney(partialAmount ?? 0) : 0
      const items = current.items.map((item) => {
        if (item.personId !== personId || item.month !== selectedMonth) return item
        const amountPaid = status === 'paid' ? item.amount : status === 'unpaid' ? 0 : Math.min(item.amount, remaining)
        if (status === 'partial') remaining = Math.max(0, Math.round((remaining - amountPaid) * 100) / 100)
        return { ...item, amountPaid: clampMoney(amountPaid, item.amount) }
      })
      return { ...current, items }
    })
  }

  const updateItemPayment = (itemId: string, status: PaymentStatus, partialAmount?: number) => {
    updateData((current) => ({
      ...current,
      items: current.items.map((item) => item.id === itemId
        ? { ...item, amountPaid: status === 'paid' ? item.amount : status === 'unpaid' ? 0 : clampMoney(partialAmount ?? 0, item.amount) }
        : item),
    }))
  }

  const deleteItem = (itemId: string) => {
    const item = data.items.find((candidate) => candidate.id === itemId)
    if (!item || !window.confirm(`Delete “${item.productName}”? This removes it from the tracker.`)) return
    updateData((current) => ({ ...current, items: current.items.filter((candidate) => candidate.id !== itemId) }))
    setToast('Payment item deleted.')
  }

  const reassignItem = (itemId: string, personId: string) => {
    const target = data.people.find((person) => person.id === personId)
    if (!target) return
    updateData((current) => ({
      ...current,
      items: current.items.map((item) => item.id === itemId ? { ...item, personId } : item),
    }))
    setToast(`Payment item moved to ${target.name}.`)
  }

  const saveScreenshots = (drafts: ScreenshotDraft[]) => {
    const now = new Date().toISOString()
    const batches: SourceBatch[] = drafts.map((draft) => ({
      id: draft.id,
      type: 'screenshot',
      fileName: draft.fileName,
      month: draft.month,
      imageDataUrl: draft.imageDataUrl,
      importedAt: now,
      parser: draft.parser,
      itemCount: draft.items.length,
    }))
    const items: PaymentItem[] = drafts.flatMap((draft) => draft.items.map((item) => ({
      id: makeId('payment'),
      personId: item.personId,
      productName: item.productName.trim(),
      amount: clampMoney(item.amount),
      amountPaid: 0,
      month: draft.month,
      installmentTerm: item.installmentTerm.trim() || undefined,
      dueDate: item.dueDate || undefined,
      sourceBatchId: draft.id,
      sourceLabel: `From SPayLater screenshot, ${monthLabel(draft.month)}`,
      createdAt: now,
    })))
    updateData((current) => ({ ...current, batches: [...current.batches, ...batches], items: [...current.items, ...items] }))
    setSelectedMonth(drafts[0]?.month ?? selectedMonth)
    setView('dashboard')
    setToast(`${items.length} screenshot item${items.length === 1 ? '' : 's'} saved.`)
  }

  const saveScannerRows = (rows: ScannerRow[], sources: ScannerSource[]) => {
    const now = new Date().toISOString()
    const batches = new Map<string, SourceBatch>()
    for (const row of rows) {
      if (!row.sourceId) continue
      const key = `${row.sourceId}|${row.month}`
      if (batches.has(key)) continue
      const source = sources.find((candidate) => candidate.id === row.sourceId)
      if (!source) continue
      batches.set(key, {
        id: makeId('scan-batch'),
        type: 'screenshot',
        fileName: source.fileName,
        month: row.month,
        imageDataUrl: source.imageDataUrl,
        importedAt: now,
        parser: 'local-ocr',
        itemCount: rows.filter((candidate) => candidate.sourceId === row.sourceId && candidate.month === row.month).length,
      })
    }
    const items: PaymentItem[] = rows.map((row) => ({
      id: makeId('payment'),
      personId: row.personId,
      productName: row.productName.trim(),
      amount: clampMoney(row.amount),
      amountPaid: 0,
      month: row.month,
      installmentTerm: row.installmentTerm.trim() || undefined,
      dueDate: row.dueDate || undefined,
      sourceBatchId: row.sourceId ? batches.get(`${row.sourceId}|${row.month}`)?.id : undefined,
      sourceLabel: row.sourceId ? `From item scanner, ${monthLabel(row.month)}` : 'Manual scanner row',
      createdAt: now,
    }))
    updateData((current) => ({ ...current, batches: [...current.batches, ...batches.values()], items: [...current.items, ...items] }))
    setSelectedMonth(rows[0]?.month ?? selectedMonth)
    setView('dashboard')
    setToast(`${items.length} scanned item${items.length === 1 ? '' : 's'} saved to the tracker.`)
  }

  const handleWorkbookFile = async (file?: File) => {
    if (!file) return
    setImportingWorkbook(true)
    try {
      setWorkbookPreview(await inspectWorkbook(file))
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'The workbook could not be read.')
    } finally {
      setImportingWorkbook(false)
      if (workbookInputRef.current) workbookInputRef.current.value = ''
    }
  }

  const importWorkbookRows = (rows: SpreadsheetRow[], replace: boolean) => {
    const now = new Date().toISOString()
    updateData((current) => {
      const basePeople = replace ? [] : [...current.people]
      const people = [...basePeople]
      const getPerson = (name: string) => {
        const existing = people.find((person) => person.name.toLowerCase() === name.toLowerCase())
        if (existing) return existing
        const created: Person = { id: makeId('person'), name, shareToken: createShareToken(), createdAt: now }
        people.push(created)
        return created
      }
      const batchesByMonth = new Map<string, SourceBatch>()
      rows.forEach((row) => {
        if (!batchesByMonth.has(row.month)) {
          const batchId = makeId('workbook')
          batchesByMonth.set(row.month, {
            id: batchId,
            type: 'workbook',
            fileName: workbookPreview?.fileName ?? 'Imported workbook',
            month: row.month,
            importedAt: now,
            parser: 'excel',
            itemCount: rows.filter((candidate) => candidate.month === row.month).length,
          })
        }
      })
      const items: PaymentItem[] = rows.map((row) => ({
        id: makeId('payment'),
        personId: getPerson(row.personName).id,
        productName: row.productName,
        amount: clampMoney(row.amount),
        amountPaid: clampMoney(row.amountPaid, row.amount),
        month: row.month,
        installmentTerm: row.installmentTerm,
        dueDate: row.dueDate,
        notes: row.notes,
        sourceBatchId: batchesByMonth.get(row.month)?.id,
        sourceLabel: `Imported from Excel, ${monthLabel(row.month)}`,
        createdAt: now,
      }))
      return {
        ...current,
        people,
        items: replace ? items : [...current.items, ...items],
        batches: replace ? [...batchesByMonth.values()] : [...current.batches, ...batchesByMonth.values()],
      }
    })
    setSelectedMonth(rows[0]?.month ?? selectedMonth)
    setWorkbookPreview(null)
    setView('dashboard')
    setToast(`${rows.length} payment rows imported.`)
  }

  const saveManualPayment = () => {
    const amount = Number(payment.amount)
    if (!payment.personId || !payment.productName.trim() || !Number.isFinite(amount) || amount <= 0 || !payment.month) {
      return setToast('Complete the person, description, month, and amount.')
    }
    const item: PaymentItem = {
      id: makeId('payment'),
      personId: payment.personId,
      productName: payment.productName.trim(),
      amount: clampMoney(amount),
      amountPaid: 0,
      month: payment.month,
      installmentTerm: payment.installmentTerm.trim() || undefined,
      dueDate: payment.dueDate || undefined,
      notes: payment.notes.trim() || undefined,
      sourceLabel: 'Manual entry',
      createdAt: new Date().toISOString(),
    }
    updateData((current) => ({ ...current, items: [...current.items, item] }))
    setSelectedMonth(payment.month)
    setPayment(initialPayment(payment.month))
    setPaymentOpen(false)
    setToast('Payment added.')
  }

  const drawerPerson = data.people.find((person) => person.id === drawerPersonId)
  const drawerItems = data.items.filter((item) => item.personId === drawerPersonId && item.month === selectedMonth)

  return (
    <div className="min-h-screen bg-[#f5f6f5] text-slate-900 dark:bg-[#121416] dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/85 backdrop-blur-xl dark:border-[#30353a] dark:bg-[#171a1d]/90">
        <div className="mx-auto flex max-w-[1500px] flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center justify-between gap-4">
            <button className="flex items-center gap-3 text-left" onClick={() => setView('dashboard')}>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-900 text-white shadow-soft"><WalletCards size={23} /></span>
              <span>
                <span className="block font-semibold tracking-tight text-slate-950">SPay Tracker</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500"><ShieldCheck size={13} className="text-emerald-600" /> Admin workspace</span>
              </span>
            </button>
            <button className="button-secondary px-3 py-2 lg:hidden" onClick={() => setPaymentOpen(true)}><Plus size={16} /> Add</button>
          </div>

          <nav className="grid grid-cols-3 rounded-2xl bg-slate-100 p-1 dark:bg-[#202428]">
            <button className={`nav-button ${view === 'dashboard' ? 'nav-active' : ''}`} onClick={() => setView('dashboard')}><LayoutDashboard size={17} /> Tracker</button>
            <button className={`nav-button ${view === 'scanner' ? 'nav-active' : ''}`} onClick={() => setView('scanner')}><ScanLine size={17} /> Item scanner</button>
            <button className={`nav-button ${view === 'importer' ? 'nav-active' : ''}`} onClick={() => setView('importer')}><Camera size={17} /> Guided import</button>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            {cloudEmail && (
              <span className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${cloudStatus === 'error' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} title={cloudEmail}>
                {cloudStatus === 'loading' || cloudStatus === 'syncing' ? <LoaderCircle className="animate-spin" size={15} /> : cloudStatus === 'error' ? <CloudOff size={15} /> : <Cloud size={15} />}
                {cloudStatus === 'loading' ? 'Loading cloud' : cloudStatus === 'syncing' ? 'Syncing' : cloudStatus === 'error' ? 'Cloud issue' : 'Cloud synced'}
              </span>
            )}
            <button className="button-secondary" onClick={() => setAddNameOpen(true)}><UserPlus size={17} /> Add name</button>
            <button className="button-secondary" onClick={() => workbookInputRef.current?.click()} disabled={importingWorkbook}><FileUp size={17} /> {importingWorkbook ? 'Reading' : 'Import Excel'}</button>
            <input ref={workbookInputRef} className="hidden" type="file" accept=".xlsx,.xls,.csv" onChange={(event) => void handleWorkbookFile(event.target.files?.[0])} />
            <button className="button-secondary" onClick={() => exportTrackerWorkbook(data)}><Download size={17} /> Export</button>
            <button className="button-secondary" onClick={() => setShareOpen(true)}><Share2 size={17} /> Share view</button>
            <ThemeToggle />
            {onSignOut && <button className="icon-button" onClick={() => void onSignOut()} aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>}
            <button className="button-primary hidden lg:inline-flex" onClick={() => { setPayment(initialPayment(selectedMonth)); setPaymentOpen(true) }}><Plus size={17} /> New payment</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">{view === 'dashboard' ? <><ReceiptText size={14} /> Payment overview</> : view === 'scanner' ? <><ScanLine size={14} /> Independent scanner</> : <><Camera size={14} /> Image to data</>}</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">{view === 'dashboard' ? 'Payments, clearly accounted for.' : view === 'scanner' ? 'Gather payment-list rows before assigning names.' : 'Import SPayLater screenshots.'}</h1>
            <p className="mt-1 text-sm text-slate-500">{view === 'dashboard' ? 'Track balances, update collection status, and open any name for the full breakdown.' : view === 'scanner' ? 'Scan several screenshots into one editable, deduplicated assignment queue.' : 'Review every extracted line before it becomes a payment record.'}</p>
          </div>
          {(storageError || cloudError) && <p className="max-w-md rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{storageError || `Cloud sync: ${cloudError}`}</p>}
        </div>

        {!data.items.length && view === 'dashboard' && (
          <div className="mb-5 flex flex-col gap-4 rounded-3xl border border-emerald-200 bg-emerald-50 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="font-semibold text-emerald-950">Import your tracker to begin</h2>
              <p className="mt-1 text-sm leading-6 text-emerald-800">Private records are no longer bundled into the public website. Import your Excel backup once in this browser.</p>
            </div>
            <button className="button-primary shrink-0 justify-center" onClick={() => workbookInputRef.current?.click()}><FileUp size={17} /> Import Excel tracker</button>
          </div>
        )}

        {view === 'dashboard' ? (
          <Dashboard
            people={data.people}
            items={data.items}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            onOpenPerson={setDrawerPersonId}
            onSetPersonStatus={setPersonStatus}
          />
        ) : view === 'scanner' ? (
          <ItemScanner
            people={data.people}
            items={data.items}
            selectedMonth={selectedMonth}
            onAddPerson={addPerson}
            onSave={saveScannerRows}
          />
        ) : (
          <ScreenshotImporter
            people={data.people}
            selectedMonth={selectedMonth}
            geminiModel={data.settings.geminiModel}
            onAddPerson={addPerson}
            onSave={saveScreenshots}
          />
        )}
      </main>

      <PersonDrawer
        person={drawerPerson}
        people={data.people}
        month={selectedMonth}
        items={drawerItems}
        batches={data.batches}
        onClose={() => setDrawerPersonId(null)}
        onUpdatePayment={updateItemPayment}
        onDeleteItem={deleteItem}
        onReassignItem={reassignItem}
        onViewSource={setSourceBatch}
        onCopied={() => setToast('Breakdown copied to clipboard.')}
        onApplyPartialTotal={(amount) => {
          if (!drawerPerson) return
          setPersonStatus(drawerPerson.id, 'partial', amount)
          setToast(`Partial payment of ₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })} recorded.`)
        }}
      />

      <Modal open={Boolean(sourceBatch)} title="Source screenshot" description={sourceBatch ? `${sourceBatch.fileName} — ${monthLabel(sourceBatch.month)}` : undefined} onClose={() => setSourceBatch(null)} size="xl">
        {sourceBatch?.imageDataUrl && <img className="mx-auto max-h-[72vh] rounded-2xl object-contain" src={sourceBatch.imageDataUrl} alt={sourceBatch.fileName} />}
      </Modal>

      <Modal open={addNameOpen} title="Add a person" description="Names can be used immediately in payments and screenshot assignments." onClose={() => setAddNameOpen(false)} size="sm">
        <label>
          <span className="field-label">Person's name</span>
          <input className="input-field mt-1" value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && saveNewName()} placeholder="e.g. Rowell" autoFocus />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button className="button-secondary" onClick={() => setAddNameOpen(false)}>Cancel</button>
          <button className="button-primary" onClick={saveNewName}><UserPlus size={17} /> Add name</button>
        </div>
      </Modal>

      <Modal open={paymentOpen} title="Add a payment" description="Create a manual payment item without a screenshot." onClose={() => setPaymentOpen(false)} size="md">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="field-label">Person</span>
            <select className="select-field mt-1 w-full" value={payment.personId} onChange={(event) => setPayment((current) => ({ ...current, personId: event.target.value }))}>
              <option value="">Select a name</option>
              {data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label>
            <span className="field-label">Billing month</span>
            <input className="input-field mt-1" type="month" value={payment.month} onChange={(event) => setPayment((current) => ({ ...current, month: event.target.value }))} />
          </label>
          <label className="sm:col-span-2">
            <span className="field-label">Product or description</span>
            <input className="input-field mt-1" value={payment.productName} onChange={(event) => setPayment((current) => ({ ...current, productName: event.target.value }))} placeholder="e.g. Phone installment" />
          </label>
          <label>
            <span className="field-label">Amount due</span>
            <input className="input-field mt-1" type="number" min="0" step="0.01" value={payment.amount} onChange={(event) => setPayment((current) => ({ ...current, amount: event.target.value }))} placeholder="0.00" />
          </label>
          <label>
            <span className="field-label">Installment term</span>
            <input className="input-field mt-1" value={payment.installmentTerm} onChange={(event) => setPayment((current) => ({ ...current, installmentTerm: event.target.value }))} placeholder="e.g. 2/6" />
          </label>
          <label>
            <span className="field-label">Due date</span>
            <input className="input-field mt-1" type="date" value={payment.dueDate} onChange={(event) => setPayment((current) => ({ ...current, dueDate: event.target.value }))} />
          </label>
          <label>
            <span className="field-label">Notes</span>
            <input className="input-field mt-1" value={payment.notes} onChange={(event) => setPayment((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional" />
          </label>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button className="button-secondary justify-center" onClick={() => setPaymentOpen(false)}>Cancel</button>
          <button className="button-primary justify-center" onClick={saveManualPayment}><Plus size={17} /> Add payment</button>
        </div>
      </Modal>

      <WorkbookImportModal preview={workbookPreview} onClose={() => setWorkbookPreview(null)} onImport={importWorkbookRows} />
      <ShareModal open={shareOpen} data={data} onClose={() => setShareOpen(false)} onCopied={setToast} realtimeEnabled={Boolean(cloudEmail && cloudStatus === 'synced')} />

      {toast && <div className="fixed bottom-5 left-1/2 z-[70] -translate-x-1/2 rounded-2xl bg-slate-950 px-4 py-3 text-sm font-medium text-white shadow-2xl">{toast}</div>}
    </div>
  )
}

export default function App() {
  const [hash, setHash] = useState(() => window.location.hash)

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/admin`)
      setHash('#/admin')
    }
    const handleHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  if (hash.startsWith('#/view/')) {
    return <GuestView payload={decodeGuestPayload(hash.slice('#/view/'.length))} />
  }

  if (hash.startsWith('#/payee/')) {
    const [shareToken = '', initialPeriod = 'all'] = hash.slice('#/payee/'.length).split('/').map(decodeURIComponent)
    return <LiveGuestView shareToken={shareToken} initialPeriod={initialPeriod} />
  }

  if (supabaseConfigured) {
    return (
      <SupabaseAuthGate>
        {(session, signOut) => <AdminApp key={session.user.id} cloudEmail={session.user.email || 'Signed-in admin'} onSignOut={signOut} />}
      </SupabaseAuthGate>
    )
  }

  return <AdminApp />
}
