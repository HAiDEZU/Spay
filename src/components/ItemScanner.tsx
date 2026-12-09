import { AlertCircle, Check, CheckCircle2, Cpu, FileImage, ImagePlus, LoaderCircle, Plus, ScanLine, Save, Sparkles, Trash2, UserPlus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ExtractedItem, PaymentItem, Person, ScannerRow, ScannerSource, ScannerWorkspace } from '../types'
import { loadScannerWorkspace, saveScannerWorkspace } from '../lib/storage'
import { compressImage } from '../lib/vision'
import { createLocalOcrEngine } from '../lib/localOcr'
import { formatCurrency, makeId, monthLabel } from '../lib/utils'

interface ItemScannerProps {
  people: Person[]
  items: PaymentItem[]
  selectedMonth: string
  onAddPerson: (name: string) => Person | undefined
  onSave: (rows: ScannerRow[], sources: ScannerSource[]) => void
}

type LocalRecognizer = (sourceId: string, imageDataUrl: string) => Promise<ExtractedItem[]>

const normalizedNameTokens = (value: string) => new Set(value
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .split(/\s+/)
  .filter((token) => token.length > 1))

const normalizedProductKey = (value: string) => value
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\s+/g, ' ')

const isDuplicateRow = (
  existing: Pick<ScannerRow, 'productName' | 'amount' | 'installmentTerm'>,
  candidate: Pick<ScannerRow, 'productName' | 'amount' | 'installmentTerm'>,
) => {
  if (Math.abs(Number(existing.amount) - Number(candidate.amount)) >= 0.01) return false
  if (existing.installmentTerm.trim() !== candidate.installmentTerm.trim()) return false
  const existingTokens = normalizedNameTokens(existing.productName)
  const candidateTokens = normalizedNameTokens(candidate.productName)
  if (!existingTokens.size || !candidateTokens.size) return false
  const shared = [...existingTokens].filter((token) => candidateTokens.has(token)).length
  return shared / Math.min(existingTokens.size, candidateTokens.size) >= 0.6
}

export function ItemScanner({ people, items, selectedMonth, onAddPerson, onSave }: ItemScannerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [workspace, setWorkspace] = useState<ScannerWorkspace>(() => {
    const loaded = loadScannerWorkspace(selectedMonth)
    const defaultMonth = loaded.defaultMonth || selectedMonth
    return {
      ...loaded,
      defaultMonth,
      rows: loaded.rows.map((row) => ({ ...row, month: defaultMonth })),
    }
  })
  const [activeSourceId, setActiveSourceId] = useState(() => workspace.sources[0]?.id ?? '')
  const [dragging, setDragging] = useState(false)
  const [scanningAll, setScanningAll] = useState(false)
  const [scanProgress, setScanProgress] = useState(0)
  const [scanStatus, setScanStatus] = useState('')
  const [bulkPersonId, setBulkPersonId] = useState('')
  const [bulkMonth, setBulkMonth] = useState(workspace.defaultMonth || selectedMonth)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')
  const activeSource = workspace.sources.find((source) => source.id === activeSourceId) ?? workspace.sources[0]
  const selectedRows = workspace.rows.filter((row) => row.selected)
  const assignedRows = workspace.rows.filter((row) => row.personId && row.productName.trim() && row.amount > 0 && row.month)
  const total = workspace.rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
  const productPersonSuggestions = useMemo(() => {
    const counts = new Map<string, Map<string, number>>()
    for (const item of items) {
      const key = normalizedProductKey(item.productName)
      if (!key || !people.some((person) => person.id === item.personId)) continue
      const personCounts = counts.get(key) ?? new Map<string, number>()
      personCounts.set(item.personId, (personCounts.get(item.personId) ?? 0) + 1)
      counts.set(key, personCounts)
    }
    return new Map([...counts].map(([key, personCounts]) => [
      key,
      [...personCounts].sort((left, right) => right[1] - left[1])[0]?.[0] ?? '',
    ]))
  }, [items, people])

  const suggestedPersonId = (productName: string) => productPersonSuggestions.get(normalizedProductKey(productName)) ?? ''

  useEffect(() => {
    setWorkspace((current) => {
      let changed = false
      const rows = current.rows.map((row) => {
        if (row.personId) return row
        const personId = productPersonSuggestions.get(normalizedProductKey(row.productName)) ?? ''
        if (!personId) return row
        changed = true
        return { ...row, personId }
      })
      return changed ? { ...current, rows } : current
    })
  }, [productPersonSuggestions])

  useEffect(() => {
    try {
      saveScannerWorkspace(workspace)
    } catch (storageError) {
      setError(storageError instanceof DOMException && storageError.name === 'QuotaExceededError'
        ? 'Browser storage is full. Save or remove older scanner images before adding more.'
        : 'The scanner workspace could not be saved.')
    }
  }, [workspace])

  const addFiles = async (files: File[]) => {
    setError('')
    const images = files.filter((file) => /^image\/(png|jpe?g|webp)$/i.test(file.type) || /\.jfif$/i.test(file.name))
    if (!images.length) return setError('Choose PNG, JPG, JPEG, JFIF, or WebP payment-list screenshots.')
    try {
      const sources: ScannerSource[] = await Promise.all(images.map(async (file) => ({
        id: makeId('scan-source'),
        fileName: file.name,
        imageDataUrl: await compressImage(file),
        state: 'ready',
        itemCount: 0,
      })))
      setWorkspace((current) => ({ ...current, sources: [...current.sources, ...sources], defaultMonth: current.defaultMonth || selectedMonth }))
      setActiveSourceId((current) => current || sources[0].id)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'The screenshots could not be prepared.')
    }
  }

  const scanSource = async (source: ScannerSource, recognize: LocalRecognizer) => {
    setWorkspace((current) => ({
      ...current,
      sources: current.sources.map((candidate) => candidate.id === source.id ? { ...candidate, state: 'scanning', error: undefined } : candidate),
    }))
    try {
      const extracted = await recognize(source.id, source.imageDataUrl)
      let addedCount = 0
      setWorkspace((current) => {
        const knownRows = [...current.rows]
        const nextRows: ScannerRow[] = []
        for (const item of extracted) {
          const row: ScannerRow = {
            id: makeId('scan-row'),
            sourceId: source.id,
            productName: item.productName,
            amount: Math.round(Number(item.amount) * 100) / 100,
            installmentTerm: item.installmentTerm,
            dueDate: item.dueDate,
            personId: suggestedPersonId(item.productName),
            month: bulkMonth || current.defaultMonth || selectedMonth,
            selected: true,
          }
          if (!knownRows.some((existing) => isDuplicateRow(existing, row))) {
            knownRows.push(row)
            nextRows.push(row)
          }
        }
        addedCount = nextRows.length
        return {
          ...current,
          rows: [...current.rows, ...nextRows],
          sources: current.sources.map((candidate) => candidate.id === source.id
            ? { ...candidate, state: 'scanned', itemCount: nextRows.length, error: undefined }
            : candidate),
        }
      })
      return extracted.length || addedCount
    } catch (scanError) {
      const message = scanError instanceof Error ? scanError.message : 'This screenshot could not be scanned.'
      setWorkspace((current) => ({
        ...current,
        sources: current.sources.map((candidate) => candidate.id === source.id ? { ...candidate, state: 'error', error: message } : candidate),
      }))
      return 0
    }
  }

  const scanAll = async () => {
    setError('')
    setScanningAll(true)
    setScanProgress(0)
    setScanStatus('Loading local OCR')
    let engine: Awaited<ReturnType<typeof createLocalOcrEngine>> | undefined
    try {
      engine = await createLocalOcrEngine(({ status, progress }) => {
        setScanStatus(status.replace(/_/g, ' '))
        setScanProgress(Math.round(progress * 100))
      })
      const sources = workspace.sources.filter((candidate) => candidate.state !== 'scanning')
      let extractedCount = 0
      for (let index = 0; index < sources.length; index += 1) {
        setScanStatus(`Reading ${index + 1} of ${sources.length}`)
        extractedCount += await scanSource(sources[index], engine.recognize)
      }
      if (!extractedCount) setError('Local OCR could not confidently find payment rows. Keep the screenshots and add or correct rows manually.')
    } catch (scanError) {
      setError(scanError instanceof Error
        ? `Local OCR could not start: ${scanError.message}`
        : 'Local OCR could not start. Check your connection once so the OCR language files can be cached.')
    } finally {
      await engine?.terminate().catch(() => undefined)
      setScanningAll(false)
      setScanProgress(0)
      setScanStatus('')
    }
  }

  const updateRow = (rowId: string, patch: Partial<ScannerRow>) => {
    setWorkspace((current) => ({ ...current, rows: current.rows.map((row) => row.id === rowId ? { ...row, ...patch } : row) }))
  }

  const updateProductName = (row: ScannerRow, productName: string) => {
    const suggestion = suggestedPersonId(productName)
    updateRow(row.id, {
      productName,
      personId: row.personId || suggestion,
    })
  }

  const updateBulkMonth = (month: string) => {
    if (!month) return
    setBulkMonth(month)
    setWorkspace((current) => ({
      ...current,
      defaultMonth: month,
      rows: current.rows.map((row) => ({ ...row, month })),
    }))
  }

  const applyBulkAssignment = () => {
    if (!selectedRows.length) return setError('Select at least one extracted row first.')
    if (!bulkPersonId) return setError('Choose a person for the selected rows.')
    setWorkspace((current) => ({
      ...current,
      rows: current.rows.map((row) => row.selected ? { ...row, personId: bulkPersonId, month: bulkMonth || row.month } : row),
      defaultMonth: bulkMonth || current.defaultMonth,
    }))
    setError('')
  }

  const addNewPerson = () => {
    const normalized = newName.trim().toLowerCase()
    if (!normalized) return setError('Enter a person\'s name first.')
    const person = people.find((candidate) => candidate.name.trim().toLowerCase() === normalized) ?? onAddPerson(newName)
    if (!person) return setError('That name could not be added.')
    setBulkPersonId(person.id)
    setNewName('')
    setError('')
  }

  const addManualRow = () => {
    setWorkspace((current) => ({
      ...current,
      rows: [...current.rows, {
        id: makeId('scan-row'),
        sourceId: activeSource?.id ?? '',
        productName: '',
        amount: 0,
        installmentTerm: '',
        dueDate: '',
        personId: bulkPersonId,
        month: bulkMonth || current.defaultMonth || selectedMonth,
        selected: true,
      }],
    }))
  }

  const saveAssigned = () => {
    if (!assignedRows.length) return setError('Assign at least one valid row to a person before saving.')
    onSave(assignedRows, workspace.sources)
    const savedIds = new Set(assignedRows.map((row) => row.id))
    setWorkspace((current) => {
      const rows = current.rows.filter((row) => !savedIds.has(row.id))
      const usedSourceIds = new Set(rows.map((row) => row.sourceId))
      return { ...current, rows, sources: current.sources.filter((source) => usedSourceIds.has(source.id) || source.state !== 'scanned') }
    })
    setError('')
  }

  const removeSource = (sourceId: string) => {
    setWorkspace((current) => ({
      ...current,
      sources: current.sources.filter((source) => source.id !== sourceId),
      rows: current.rows.filter((row) => row.sourceId !== sourceId),
    }))
    if (activeSourceId === sourceId) setActiveSourceId('')
  }

  const clearWorkspace = () => {
    if (!window.confirm('Clear all scanner screenshots and unsaved extracted rows?')) return
    setWorkspace({ version: 1, sources: [], rows: [], defaultMonth: selectedMonth })
    setActiveSourceId('')
    setBulkMonth(selectedMonth)
    if (fileInputRef.current) fileInputRef.current.value = ''
    setError('')
  }

  return (
    <div className="space-y-5">
      <section className="card overflow-hidden">
        <div className="grid lg:grid-cols-[0.86fr_1.14fr]">
          <div className="bg-emerald-950 p-6 text-white sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex rounded-2xl bg-white/10 p-3 text-emerald-100"><ScanLine size={25} /></span>
              {workspace.sources.length > 0 && <button className="rounded-xl px-3 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-white/10" onClick={clearWorkspace}><Trash2 className="mr-1.5 inline" size={15} /> Clear images</button>}
            </div>
            <p className="mt-6 text-sm font-semibold uppercase tracking-[0.16em] text-emerald-200">Independent item scanner</p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-tight">Scan every row, then assign names in one place.</h2>
            <p className="mt-4 text-base leading-7 text-emerald-100">Upload overlapping Shopee or SPayLater screenshots. The scanner gathers product names, prices, and installment progress into one deduplicated review queue.</p>

            <button
              className={`mt-7 flex min-h-44 w-full flex-col items-center justify-center rounded-3xl border-2 border-dashed px-5 text-center transition ${dragging ? 'border-emerald-300 bg-white/15' : 'border-white/25 bg-white/5 hover:bg-white/10'}`}
              onClick={() => fileInputRef.current?.click()}
              onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(Array.from(event.dataTransfer.files)) }}
            >
              <ImagePlus size={27} />
              <span className="mt-3 font-semibold">Drop payment-list screenshots</span>
              <span className="mt-1 text-sm text-emerald-200">PNG, JPG, JFIF, or WebP. Select several at once.</span>
            </button>
            <input ref={fileInputRef} className="hidden" type="file" accept="image/png,image/jpeg,image/webp,.jfif" multiple onChange={(event) => void addFiles(Array.from(event.target.files ?? []))} />
          </div>

          <div className="flex min-h-[520px] flex-col bg-slate-950">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 text-white">
              <div className="min-w-0">
                <p className="font-semibold">Source preview</p>
                <p className="mt-0.5 max-w-xs truncate text-sm text-slate-400">{activeSource?.fileName ?? 'Upload screenshots to begin'}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {activeSource && <SourceState source={activeSource} progress={scanningAll ? scanProgress : 0} />}
                {workspace.sources.length > 0 && <button className="rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10" onClick={clearWorkspace}><Trash2 className="mr-1.5 inline" size={14} /> Clear all</button>}
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center p-3">
              {activeSource ? <img className="max-h-[680px] w-full rounded-xl object-contain" src={activeSource.imageDataUrl} alt={activeSource.fileName} /> : <div className="text-center text-slate-500"><FileImage className="mx-auto" size={34} /><p className="mt-3 text-sm">Each screenshot remains available for verification.</p></div>}
            </div>
            {workspace.sources.length > 0 && (
              <div className="scrollbar-none flex gap-2 overflow-x-auto border-t border-white/10 p-3">
                {workspace.sources.map((source) => (
                  <button key={source.id} className={`group relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border-2 ${source.id === activeSource?.id ? 'border-emerald-400' : 'border-transparent'}`} onClick={() => setActiveSourceId(source.id)}>
                    <img className="h-full w-full object-cover" src={source.imageDataUrl} alt="" />
                    {source.state === 'scanning' && <span className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-white"><LoaderCircle className="animate-spin" size={18} /></span>}
                    <span className="absolute right-1 top-1 hidden rounded-md bg-slate-950/70 p-1 text-white group-hover:block" onClick={(event) => { event.stopPropagation(); removeSource(source.id) }}><X size={13} /></span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="card p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="eyebrow"><Sparkles size={14} /> Row extraction</p>
            <p className="mt-1 text-sm text-slate-500">Installment markers such as [1/3] are captured separately. Section labels and totals are ignored.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
              <Cpu size={17} /> Runs locally · no API key
            </div>
            <button className="button-primary min-w-48 justify-center" disabled={!workspace.sources.length || scanningAll} onClick={scanAll}>{scanningAll ? <LoaderCircle className="animate-spin" size={17} /> : <ScanLine size={17} />}{scanningAll ? `${scanStatus || 'Scanning'}${scanProgress ? ` · ${scanProgress}%` : ''}` : `Scan ${workspace.sources.length || ''} screenshot${workspace.sources.length === 1 ? '' : 's'} locally`}</button>
          </div>
        </div>
        {error && <div className="mt-3 flex gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700"><AlertCircle className="mt-0.5 shrink-0" size={16} />{error}</div>}
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
          <div className="grid gap-5 2xl:grid-cols-[minmax(240px,0.65fr)_minmax(760px,1.35fr)] 2xl:items-end">
            <div>
              <p className="eyebrow"><CheckCircle2 size={14} /> Gathered items</p>
              <h2 className="mt-2 text-xl font-semibold text-slate-950">One assignment queue</h2>
              <p className="mt-1 text-sm text-slate-500">{workspace.rows.length} row{workspace.rows.length === 1 ? '' : 's'} totaling {formatCurrency(total)}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end xl:grid-cols-[minmax(190px,1fr)_200px_auto_auto]">
              <label className="min-w-0">
                <span className="field-label">Assign selected to</span>
                <select className="select-field mt-1 w-full" value={bulkPersonId} onChange={(event) => setBulkPersonId(event.target.value)}><option value="">Choose a name</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
              </label>
              <label className="min-w-0">
                <span className="field-label">Billing month</span>
                <input className="input-field mt-1 w-full" type="month" value={bulkMonth} onChange={(event) => updateBulkMonth(event.target.value)} />
              </label>
              <button className="button-secondary min-h-11 justify-center whitespace-nowrap" onClick={applyBulkAssignment}><Check size={17} /> Apply to {selectedRows.length} selected</button>
              <button className="button-secondary min-h-11 justify-center whitespace-nowrap" onClick={addManualRow}><Plus size={17} /> Add row manually</button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 rounded-2xl bg-slate-50 p-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end dark:bg-slate-800/70">
            <label className="min-w-0">
              <span className="field-label">Add another name</span>
              <input className="input-field mt-1" value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addNewPerson() } }} placeholder="Person's name" />
            </label>
            <button className="button-secondary min-h-11 justify-center whitespace-nowrap" onClick={addNewPerson}><UserPlus size={17} /> Add name</button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {workspace.rows.length ? workspace.rows.map((row, index) => {
            const source = workspace.sources.find((candidate) => candidate.id === row.sourceId)
            return (
              <article key={row.id} className="grid gap-3 px-4 py-4 lg:grid-cols-[auto_minmax(260px,2fr)_minmax(110px,0.7fr)_minmax(105px,0.65fr)_minmax(150px,0.9fr)_minmax(150px,0.9fr)_auto] lg:items-start sm:px-6">
                <label className="flex items-center gap-2 md:self-center"><input className="h-4 w-4 accent-emerald-700" type="checkbox" checked={row.selected} onChange={(event) => updateRow(row.id, { selected: event.target.checked })} /><span className="text-sm font-semibold text-slate-400">{index + 1}</span></label>
                <label><span className="field-label">Product name</span><input className="input-field mt-1" value={row.productName} onChange={(event) => updateProductName(row, event.target.value)} placeholder="Product or order name" /><button className="mt-1 max-w-full truncate text-left text-xs font-medium text-emerald-700" onClick={() => source && setActiveSourceId(source.id)}>{source?.fileName ?? 'Manual row'}</button></label>
                <label><span className="field-label">Price</span><input className="input-field mt-1" type="number" min="0" step="0.01" value={row.amount || ''} onChange={(event) => updateRow(row.id, { amount: Number(event.target.value) })} /></label>
                <label><span className="field-label">Term</span><input className="input-field mt-1" value={row.installmentTerm} onChange={(event) => updateRow(row.id, { installmentTerm: event.target.value })} placeholder="1/3" /></label>
                <label><span className="field-label">Person</span><select className="select-field mt-1 w-full" value={row.personId} onChange={(event) => updateRow(row.id, { personId: event.target.value })}><option value="">Unassigned</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>{suggestedPersonId(row.productName) && row.personId === suggestedPersonId(row.productName) && <span className="mt-1 block truncate text-xs font-medium text-emerald-700">Suggested from saved items</span>}</label>
                <label><span className="field-label">Month</span><input className="input-field mt-1 bg-slate-50 text-slate-600" type="month" value={row.month} disabled /><span className="mt-1 block text-xs text-slate-400">Synced with billing month</span></label>
                <button className="icon-button mt-6 text-slate-400 hover:text-rose-600" onClick={() => setWorkspace((current) => ({ ...current, rows: current.rows.filter((candidate) => candidate.id !== row.id) }))} aria-label={`Remove row ${index + 1}`}><Trash2 size={17} /></button>
              </article>
            )
          }) : (
            <div className="px-6 py-16 text-center"><ScanLine className="mx-auto text-slate-300" size={34} /><h3 className="mt-4 font-semibold text-slate-900">No gathered rows yet</h3><p className="mt-1 text-sm text-slate-500">Upload screenshots and scan them, or add a row manually.</p></div>
          )}
        </div>

        <footer className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-sm text-slate-500">{assignedRows.length} of {workspace.rows.length} rows are ready to save.</p>
          <button className="button-primary justify-center" disabled={!assignedRows.length} onClick={saveAssigned}><Save size={17} /> Save assigned items to tracker</button>
        </footer>
      </section>
    </div>
  )
}

function SourceState({ source, progress }: { source: ScannerSource; progress: number }) {
  if (source.state === 'scanning') return <span className="inline-flex items-center gap-2 text-sm text-amber-300"><LoaderCircle className="animate-spin" size={16} /> Scanning{progress ? ` ${progress}%` : ''}</span>
  if (source.state === 'scanned') return <span className="inline-flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 size={16} /> {source.itemCount} new rows</span>
  if (source.state === 'error') return <span className="inline-flex items-center gap-2 text-sm text-rose-300"><AlertCircle size={16} /> Needs review</span>
  return <span className="text-sm text-slate-400">Ready to scan</span>
}
