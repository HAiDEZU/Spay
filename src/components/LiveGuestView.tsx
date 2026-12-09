import { useCallback, useEffect, useState } from 'react'
import type { GuestSharePayload } from '../types'
import { fetchPayeeTracker, subscribeToPayeeTracker, supabaseConfigured } from '../lib/supabase'
import { GuestView } from './GuestView'

interface LiveGuestViewProps {
  shareToken: string
  initialPeriod: string
}

export function LiveGuestView({ shareToken, initialPeriod }: LiveGuestViewProps) {
  const [payload, setPayload] = useState<GuestSharePayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [connectionStatus, setConnectionStatus] = useState('CONNECTING')

  const refresh = useCallback(async () => {
    try {
      const next = await fetchPayeeTracker(shareToken)
      setPayload(next)
      setError(next ? '' : 'This payee link is invalid or has been disabled.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The live tracker could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [shareToken])

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false)
      setError('Live sharing is not configured for this deployment.')
      return
    }
    void refresh()
    return subscribeToPayeeTracker(shareToken, () => void refresh(), setConnectionStatus)
  }, [refresh, shareToken])

  return <GuestView key={shareToken} payload={payload} initialPeriod={initialPeriod} live loading={loading} error={error} connectionStatus={connectionStatus} />
}
