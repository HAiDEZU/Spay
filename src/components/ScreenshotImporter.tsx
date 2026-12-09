import { AlertCircle, CheckCircle2, Image as ImageIcon, KeyRound, LoaderCircle, Plus, Save, ScanText, Sparkles, Trash2, UploadCloud } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ExtractedItem, Person, ScreenshotDraft } from '../types'
import { compressImage, parseScreenshotWithGemini } from '../lib/vision'
import { formatCurrency, makeId, monthLabel } from '../lib/utils'

interface ScreenshotImporterProps {
  people: Person[]
  selectedMonth: string
  geminiModel: string
  onAddPerson: (name: string) => Person | undefined
  onSave: (drafts: ScreenshotDraft[]) => void
}

const blankItem = (): ExtractedItem => ({
  id: makeId('extracted'),
  productName: '',
  amount: 0,
  installmentTerm: '',
  dueDate: '',
  personId: '',
})

export function ScreenshotImporter({ people, selectedMonth, geminiModel, onAddPerson, onSave }: ScreenshotImporterProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [drafts, setDrafts] = useState<ScreenshotDraft[]>([])
  const [activeId, setActiveId] = useState('')
  const [dragging, setDragging] = useState(false)
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem('spay-tracker:gemini-key') ?? '')
  const [showKey, setShowKey] = useState(false)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')
  const active = drafts.find((draft) => draft.id === activeId) ?? drafts[0]

  const updateDraft = (draftId: string, patch: Partial<ScreenshotDraft>) => {
    setDrafts((current) => current.map((draft) => draft.id === draftId ? { ...draft, ...patch } : draft))
  }

  const updateItem = (itemId: string, patch: Partial<ExtractedItem>) => {
    if (!active) return
    updateDraft(active.id, { items: active.items.map((item) => item.id === itemId ? { ...item, ...patch } : item) })
  }

  const addFiles = async (files: File[]) => {
    setError('')
    const images = files.filter((file) => /^image\/(png|jpe?g|webp)$/i.test(file.type))
    if (!images.length) return setError('Choose PNG, JPG, JPEG, or WebP screenshots.')
    try {
      const next = await Promise.all(images.map(async (file) => ({
        id: makeId('screenshot'),
        fileName: file.name,
        mimeType: 'image/jpeg',
        imageDataUrl: await compressImage(file),
        month: selectedMonth,
        items: [blankItem()],
        parser: 'manual' as const,
        state: 'ready' as const,
      })))
      setDrafts((current) => [...current, ...next])
      setActiveId((current) => current || next[0].id)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'The screenshots could not be prepared.')
    }
  }

  const extractActive = async () => {
    if (!active) return
    if (!apiKey.trim()) return setError('Add your Gemini API key first, or enter the rows manually.')
    sessionStorage.setItem('spay-tracker:gemini-key', apiKey.trim())
    setError('')
    updateDraft(active.id, { state: 'parsing', error: undefined })
    try {
      const items = await parseScreenshotWithGemini(active.imageDataUrl, apiKey, geminiModel)
      if (!items.length) throw new Error('No line items were detected. Add them manually or try a clearer screenshot.')
      updateDraft(active.id, { items, parser: 'gemini', state: 'ready' })
    } catch (parseError) {
      const message = parseError instanceof Error ? parseError.message : 'Automatic extraction failed.'
      updateDraft(active.id, { state: 'error', error: message })
      setError(message)
    }
  }

  const addNewPerson = () => {
    const normalized = newName.trim().toLowerCase()
    if (!normalized) return setError('Enter a person\'s name first.')
    const created = people.find((candidate) => candidate.name.trim().toLowerCase() === normalized) ?? onAddPerson(newName)
    if (!created) return setError('That name could not be added.')
    if (active?.items.length) {
      updateDraft(active.id, {
        items: active.items.map((item) => item.personId ? item : { ...item, personId: created.id }),
      })
    }
    setNewName('')
    setError('')
  }

  const saveBatch = () => {
    const meaningful = drafts.map((draft) => ({
      ...draft,
      items: draft.items.filter((item) => item.productName.trim() && item.amount > 0),
    })).filter((draft) => draft.items.length)
    if (!meaningful.length) return setError('Add at least one product with a price before saving.')
    const unassigned = meaningful.flatMap((draft) => draft.items).some((item) => !item.personId)
    if (unassigned) return setError('Assign every extracted item to a person before saving.')
    onSave(meaningful)
    setDrafts([])
    setActiveId('')
    setError('')
  }

  if (!drafts.length) {
    return (
      <section className="card overflow-hidden">
        <div className="grid min-h-[620px] lg:grid-cols-[0.95fr_1.05fr]">
          <div className="flex flex-col justify-between bg-emerald-950 p-7 text-white sm:p-10">
            <div>
              <span className="inline-flex rounded-2xl bg-white/10 p-3 text-emerald-100"><ScanText size={25} /></span>
              <p className="mt-7 text-sm font-medium uppercase tracking-[0.16em] text-emerald-200">Screenshot importer</p>
              <h2 className="mt-3 max-w-lg text-3xl font-semibold leading-tight tracking-tight">Turn SPayLater screenshots into assigned payment records.</h2>
              <p className="mt-4 max-w-xl text-base leading-7 text-emerald-100">Upload one or several screenshots, verify the extracted rows, assign each item to a name, and save the batch to a billing month.</p>
            </div>
            <div className="mt-10 grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {['Upload screenshots', 'Review every row', 'Assign and save'].map((label, index) => (
                <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <span className="text-xs font-semibold text-emerald-300">0{index + 1}</span>
                  <p className="mt-2 text-sm font-medium">{label}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-center p-6 sm:p-10">
            <button
              className={`flex min-h-80 w-full max-w-xl flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 text-center transition ${dragging ? 'border-emerald-500 bg-emerald-50' : 'border-slate-300 bg-slate-50 hover:border-emerald-400 hover:bg-emerald-50/50'}`}
              onClick={() => inputRef.current?.click()}
              onDragEnter={(event) => { event.preventDefault(); setDragging(true) }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(Array.from(event.dataTransfer.files)) }}
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white text-emerald-700 shadow-soft"><UploadCloud size={28} /></span>
              <h3 className="mt-6 text-lg font-semibold text-slate-950">Drop Shopee screenshots here</h3>
              <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">PNG, JPG, JPEG, or WebP. Multiple screenshots are supported in one batch.</p>
              <span className="button-primary mt-6">Choose screenshots</span>
              {error && <span className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-rose-600"><AlertCircle size={16} />{error}</span>}
            </button>
            <input ref={inputRef} className="hidden" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => void addFiles(Array.from(event.target.files ?? []))} />
          </div>
        </div>
      </section>
    )
  }

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <p className="eyebrow"><Sparkles size={14} /> AI extraction</p>
            <p className="mt-1 text-sm text-slate-500">The API key stays in this browser tab and is sent only to Google for extraction.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 sm:w-80">
              <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input className="input-field pl-9 pr-16" type={showKey ? 'text' : 'password'} placeholder="Gemini API key" value={apiKey} onChange={(event) => setApiKey(event.target.value)} />
              <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100" onClick={() => setShowKey((value) => !value)}>{showKey ? 'Hide' : 'Show'}</button>
            </div>
            <button className="button-secondary justify-center" onClick={extractActive} disabled={active?.state === 'parsing'}>
              {active?.state === 'parsing' ? <LoaderCircle className="animate-spin" size={17} /> : <Sparkles size={17} />}
              {active?.state === 'parsing' ? 'Extracting' : 'Auto-extract'}
            </button>
            <button className="button-primary justify-center" onClick={saveBatch}><Save size={17} /> Save batch</button>
          </div>
        </div>
        {error && <div className="mt-3 flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700"><AlertCircle className="mt-0.5 shrink-0" size={16} />{error}</div>}
      </section>

      <section className="grid gap-4 xl:grid-cols-[0.78fr_1.22fr]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <p className="text-sm font-semibold text-slate-950">Source screenshot</p>
              <p className="mt-0.5 max-w-56 truncate text-xs text-slate-500">{active?.fileName}</p>
            </div>
            <button className="button-secondary px-3 py-2" onClick={() => inputRef.current?.click()}><Plus size={16} /> Add</button>
            <input ref={inputRef} className="hidden" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => void addFiles(Array.from(event.target.files ?? []))} />
          </div>
          <div className="flex min-h-[520px] items-center justify-center bg-slate-950 p-3">
            {active && <img className="max-h-[700px] w-full rounded-xl object-contain" src={active.imageDataUrl} alt={active.fileName} />}
          </div>
          <div className="scrollbar-none flex gap-2 overflow-x-auto border-t border-slate-200 p-3">
            {drafts.map((draft) => (
              <button key={draft.id} className={`relative h-16 w-14 shrink-0 overflow-hidden rounded-xl border-2 ${draft.id === active?.id ? 'border-emerald-500' : 'border-transparent'}`} onClick={() => setActiveId(draft.id)}>
                <img className="h-full w-full object-cover" src={draft.imageDataUrl} alt="" />
                {draft.state === 'parsing' && <span className="absolute inset-0 flex items-center justify-center bg-slate-950/50 text-white"><LoaderCircle className="animate-spin" size={17} /></span>}
              </button>
            ))}
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-950">Extracted items</p>
              <p className="mt-0.5 text-xs text-slate-500">Review names and amounts before saving.</p>
            </div>
            <label className="block sm:w-48">
              <span className="field-label">Billing month</span>
              <input className="input-field mt-1" type="month" value={active?.month ?? selectedMonth} onChange={(event) => active && updateDraft(active.id, { month: event.target.value })} />
            </label>
          </div>

          <div className="space-y-3 p-4 sm:p-5">
            {active?.items.map((item, index) => (
              <article key={item.id} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">Item {index + 1}</p>
                  <button className="icon-button h-8 w-8 text-slate-400 hover:text-rose-600" onClick={() => updateDraft(active.id, { items: active.items.filter((candidate) => candidate.id !== item.id) })} aria-label="Remove item"><Trash2 size={15} /></button>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <label className="md:col-span-2">
                    <span className="field-label">Product name</span>
                    <input className="input-field mt-1" value={item.productName} onChange={(event) => updateItem(item.id, { productName: event.target.value })} placeholder="e.g. Wireless earbuds" />
                  </label>
                  <label>
                    <span className="field-label">Monthly amount</span>
                    <input className="input-field mt-1" type="number" min="0" step="0.01" value={item.amount || ''} onChange={(event) => updateItem(item.id, { amount: Number(event.target.value) })} placeholder="0.00" />
                  </label>
                  <label>
                    <span className="field-label">Installment term</span>
                    <input className="input-field mt-1" value={item.installmentTerm} onChange={(event) => updateItem(item.id, { installmentTerm: event.target.value })} placeholder="e.g. 2/6" />
                  </label>
                  <label>
                    <span className="field-label">Due date</span>
                    <input className="input-field mt-1" type="date" value={item.dueDate} onChange={(event) => updateItem(item.id, { dueDate: event.target.value })} />
                  </label>
                  <label>
                    <span className="field-label">Assign to</span>
                    <select className="select-field mt-1 w-full" value={item.personId} onChange={(event) => updateItem(item.id, { personId: event.target.value })}>
                      <option value="">Select a name</option>
                      {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                    </select>
                  </label>
                </div>
              </article>
            ))}

            <button className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 py-3 text-sm font-semibold text-slate-600 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800" onClick={() => active && updateDraft(active.id, { items: [...active.items, blankItem()] })}><Plus size={17} /> Add item manually</button>

            <div className="rounded-2xl border border-slate-200 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <label className="flex-1">
                  <span className="field-label">Add another name</span>
                  <input className="input-field mt-1" value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addNewPerson() } }} placeholder="Person's name" />
                </label>
                <button className="button-secondary justify-center" onClick={addNewPerson}><Plus size={17} /> Add name</button>
              </div>
            </div>
          </div>

          <footer className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="inline-flex items-center gap-2 text-sm text-slate-500">
              {active?.parser === 'gemini' ? <CheckCircle2 className="text-emerald-600" size={17} /> : <ImageIcon size={17} />}
              {active?.items.length ?? 0} row{active?.items.length === 1 ? '' : 's'} for {active ? monthLabel(active.month) : ''}
            </span>
            <span className="text-sm font-semibold tabular-nums text-slate-900">{formatCurrency(active?.items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) ?? 0)}</span>
          </footer>
        </div>
      </section>
    </div>
  )
}
