import type { GuestSharePayload, PaymentItem, Person } from '../types'

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

const base64ToBytes = (value: string) => {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

export const createGuestPayload = (person: Person, items: PaymentItem[], period: string): GuestSharePayload => ({
  version: 1,
  personName: person.name,
  period,
  sharedAt: new Date().toISOString(),
  items: items
    .filter((item) => item.personId === person.id && (period === 'all' || item.month === period))
    .map((item) => ({
      productName: item.productName,
      amount: item.amount,
      amountPaid: item.amountPaid,
      month: item.month,
      installmentTerm: item.installmentTerm,
      dueDate: item.dueDate,
    })),
})

export const encodeGuestPayload = (payload: GuestSharePayload) =>
  bytesToBase64(new TextEncoder().encode(JSON.stringify(payload)))

export const decodeGuestPayload = (encoded: string): GuestSharePayload | null => {
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64ToBytes(encoded))) as GuestSharePayload
    if (payload.version !== 1 || !payload.personName || !Array.isArray(payload.items)) return null
    return payload
  } catch {
    return null
  }
}

export const buildGuestUrl = (payload: GuestSharePayload) => {
  const base = window.location.href.split('#')[0]
  return `${base}#/view/${encodeGuestPayload(payload)}`
}

export const buildLiveGuestUrl = (shareToken: string, period = 'all') => {
  const base = window.location.href.split('#')[0]
  return `${base}#/payee/${encodeURIComponent(shareToken)}/${encodeURIComponent(period)}`
}

export const buildAdminUrl = () => `${window.location.href.split('#')[0]}#/admin`
