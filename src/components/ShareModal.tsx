import { Check, Clipboard, Eye, Link2, LockKeyhole, ShieldAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { TrackerData } from '../types'
import { buildAdminUrl, buildGuestUrl, buildLiveGuestUrl, createGuestPayload } from '../lib/share'
import { copyText, monthLabel } from '../lib/utils'
import { Modal } from './Modal'

interface ShareModalProps {
  open: boolean
  data: TrackerData
  onClose: () => void
  onCopied: (message: string) => void
  realtimeEnabled?: boolean
}

export function ShareModal({ open, data, onClose, onCopied, realtimeEnabled = false }: ShareModalProps) {
  const [personId, setPersonId] = useState(data.people[0]?.id ?? '')
  const [period, setPeriod] = useState('all')
  const [copied, setCopied] = useState<'admin' | 'guest' | null>(null)
  const months = useMemo(() => [...new Set(data.items.filter((item) => !personId || item.personId === personId).map((item) => item.month))].sort().reverse(), [data.items, personId])
  const person = data.people.find((candidate) => candidate.id === personId)
  const payload = person ? createGuestPayload(person, data.items, period) : null
  const isLiveLink = Boolean(realtimeEnabled && person?.shareToken)
  const guestUrl = isLiveLink && person?.shareToken
    ? buildLiveGuestUrl(person.shareToken, period)
    : payload ? buildGuestUrl(payload) : ''
  const adminUrl = buildAdminUrl()
  const isLocal = window.location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(window.location.hostname)

  const copy = async (kind: 'admin' | 'guest', value: string) => {
    await copyText(value)
    setCopied(kind)
    onCopied(kind === 'admin' ? 'Admin link copied.' : 'Guest view link copied.')
    window.setTimeout(() => setCopied(null), 2200)
  }

  return (
    <Modal open={open} title="Share tracker views" description="Use the admin link for management and create client-specific read-only links." onClose={onClose} size="lg">
      <div className="space-y-5">
        {isLocal && (
          <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
            <ShieldAlert className="mt-0.5 shrink-0" size={19} />
            <p className="text-sm leading-6"><strong>Local preview:</strong> these links only work on this computer. After publishing the <code>dist</code> folder, create the guest link again from the live website.</p>
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="metric-icon shrink-0 bg-slate-100 text-slate-700"><LockKeyhole size={18} /></span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-950">Admin workspace</h3>
              <p className="mt-1 text-sm leading-6 text-slate-500">This route opens the editable tracker stored in your browser. Do not share it with clients.</p>
              <div className="mt-3 flex gap-2">
                <input className="input-field min-w-0 flex-1" value={adminUrl} readOnly />
                <button className="button-secondary shrink-0" onClick={() => copy('admin', adminUrl)}>{copied === 'admin' ? <Check size={17} /> : <Clipboard size={17} />} Copy</button>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 sm:p-5 dark:border-emerald-900/80 dark:bg-[#17251f]">
          <div className="flex items-start gap-3">
            <span className="metric-icon shrink-0 bg-white text-emerald-700 dark:bg-[#243029] dark:text-emerald-300"><Eye size={18} /></span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-emerald-950 dark:text-emerald-200">Client guest view</h3>
              <p className="mt-1 text-sm leading-6 text-emerald-800 dark:text-emerald-300/90">{isLiveLink ? 'This stable read-only link updates automatically whenever you change this payee’s payments.' : 'The link contains a read-only snapshot for one person. It excludes screenshots, notes, other names, and admin controls.'}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label>
              <span className="field-label">Client</span>
              <select className="select-field mt-1 w-full" value={personId} onChange={(event) => { setPersonId(event.target.value); setPeriod('all') }}>
                <option value="">Select a client</option>
                {data.people.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
              </select>
            </label>
            <label>
              <span className="field-label">Shared period</span>
              <select className="select-field mt-1 w-full" value={period} onChange={(event) => setPeriod(event.target.value)} disabled={!personId}>
                <option value="all">All months</option>
                {months.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-3 flex gap-2">
            <input className="input-field min-w-0 flex-1" value={guestUrl} readOnly placeholder="Select a client to create a link" />
            <button className="button-primary shrink-0" disabled={!guestUrl} onClick={() => copy('guest', guestUrl)}>{copied === 'guest' ? <Check size={17} /> : <Link2 size={17} />} Copy {isLiveLink ? 'live' : 'guest'} link</button>
          </div>
          <p className="mt-3 text-xs leading-5 text-emerald-800 dark:text-emerald-300/80">{isLiveLink ? 'Anyone holding this private link can view this payee’s live totals. The token is intentionally unguessable; do not post it publicly.' : 'Anyone with the guest link can view that snapshot. Create a new link after updating payments.'}</p>
        </section>
      </div>
    </Modal>
  )
}
