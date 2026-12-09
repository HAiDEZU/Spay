import type { ScannerWorkspace, TrackerData } from '../types'

export const STORAGE_KEY = 'spay-tracker:data:v1'
export const SCANNER_STORAGE_KEY = 'spay-tracker:scanner:v1'

export const createEmptyTrackerData = (): TrackerData => ({
  version: 1,
  people: [],
  items: [],
  batches: [],
  settings: {
    currency: 'PHP',
    geminiModel: 'gemini-3.8-flash',
  },
  updatedAt: new Date().toISOString(),
})

export const loadTrackerData = (): TrackerData => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createEmptyTrackerData()
    const parsed = JSON.parse(raw) as TrackerData
    if (parsed.version !== 1 || !Array.isArray(parsed.people) || !Array.isArray(parsed.items)) {
      return createEmptyTrackerData()
    }
    return parsed
  } catch {
    return createEmptyTrackerData()
  }
}

export const saveTrackerData = (data: TrackerData) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

export const loadScannerWorkspace = (defaultMonth: string): ScannerWorkspace => {
  try {
    const raw = localStorage.getItem(SCANNER_STORAGE_KEY)
    if (!raw) return { version: 1, sources: [], rows: [], defaultMonth }
    const parsed = JSON.parse(raw) as ScannerWorkspace
    if (parsed.version !== 1 || !Array.isArray(parsed.sources) || !Array.isArray(parsed.rows)) throw new Error('Invalid scanner workspace')
    return parsed
  } catch {
    return { version: 1, sources: [], rows: [], defaultMonth }
  }
}

export const saveScannerWorkspace = (workspace: ScannerWorkspace) => {
  localStorage.setItem(SCANNER_STORAGE_KEY, JSON.stringify(workspace))
}

