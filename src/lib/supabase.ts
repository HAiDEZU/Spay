import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import type { GuestSharePayload, TrackerData } from '../types'
import { createEmptyTrackerData } from './storage'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  || import.meta.env.VITE_SUPABASE_ANON_KEY
  || ''
).trim()

export const supabaseConfigured = Boolean(supabaseUrl && supabaseKey)

export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

export const createShareToken = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16)
    const value = character === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

export const ensureShareTokens = (data: TrackerData): TrackerData => ({
  ...data,
  people: data.people.map((person) => ({
    ...person,
    shareToken: person.shareToken || createShareToken(),
  })),
})

export const mergeLocalScreenshotData = (remote: TrackerData, local: TrackerData): TrackerData => ({
  ...remote,
  batches: remote.batches.map((batch) => ({
    ...batch,
    imageDataUrl: local.batches.find((candidate) => candidate.id === batch.id)?.imageDataUrl,
  })),
})

const requireSupabase = () => {
  if (!supabase) throw new Error('Supabase is not configured. Add the required Vite environment variables.')
  return supabase
}

export const fetchAdminTracker = async (): Promise<TrackerData> => {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_admin_tracker')
  if (error) throw error
  if (!data || typeof data !== 'object') return createEmptyTrackerData()
  return ensureShareTokens(data as TrackerData)
}

export const syncTrackerSnapshot = async (tracker: TrackerData) => {
  const client = requireSupabase()
  const sanitized: TrackerData = {
    ...ensureShareTokens(tracker),
    batches: tracker.batches.map(({ imageDataUrl: _imageDataUrl, ...batch }) => batch),
  }
  const { error } = await client.rpc('sync_tracker_snapshot', { p_payload: sanitized })
  if (error) throw error
}

export const fetchPayeeTracker = async (shareToken: string): Promise<GuestSharePayload | null> => {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_payee_tracker', { p_share_token: shareToken })
  if (error) throw error
  return data ? data as GuestSharePayload : null
}

export const subscribeToPayeeTracker = (
  shareToken: string,
  onUpdate: () => void,
  onStatus: (status: string) => void,
) => {
  const client = requireSupabase()
  let channel: RealtimeChannel | null = client
    .channel(`payee:${shareToken}`, { config: { private: false } })
    .on('broadcast', { event: 'tracker_updated' }, onUpdate)
    .subscribe((status) => onStatus(status))

  return () => {
    if (channel) void client.removeChannel(channel)
    channel = null
  }
}
