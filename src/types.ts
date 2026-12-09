export type PaymentStatus = 'unpaid' | 'partial' | 'paid'

export interface Person {
  id: string
  name: string
  shareToken?: string
  createdAt: string
}

export interface PaymentItem {
  id: string
  personId: string
  productName: string
  amount: number
  amountPaid: number
  month: string
  installmentTerm?: string
  dueDate?: string
  notes?: string
  sourceBatchId?: string
  sourceLabel?: string
  createdAt: string
}

export interface SourceBatch {
  id: string
  type: 'screenshot' | 'workbook'
  fileName: string
  month: string
  imageDataUrl?: string
  importedAt: string
  parser?: 'gemini' | 'local-ocr' | 'manual' | 'excel'
  itemCount: number
}

export interface TrackerData {
  version: 1
  people: Person[]
  items: PaymentItem[]
  batches: SourceBatch[]
  settings: {
    currency: 'PHP'
    geminiModel: string
  }
  updatedAt: string
}

export interface GuestPaymentItem {
  productName: string
  amount: number
  amountPaid: number
  month: string
  installmentTerm?: string
  dueDate?: string
}

export interface GuestSharePayload {
  version: 1
  personName: string
  period: string
  sharedAt: string
  items: GuestPaymentItem[]
}

export type CloudSyncStatus = 'local' | 'loading' | 'syncing' | 'synced' | 'error'

export interface ExtractedItem {
  id: string
  productName: string
  amount: number
  installmentTerm: string
  dueDate: string
  personId: string
}

export interface ScreenshotDraft {
  id: string
  fileName: string
  mimeType: string
  imageDataUrl: string
  month: string
  items: ExtractedItem[]
  parser: 'gemini' | 'manual'
  state: 'ready' | 'parsing' | 'error'
  error?: string
}

export interface ScannerSource {
  id: string
  fileName: string
  imageDataUrl: string
  state: 'ready' | 'scanning' | 'scanned' | 'error'
  error?: string
  itemCount: number
}

export interface ScannerRow {
  id: string
  sourceId: string
  productName: string
  amount: number
  installmentTerm: string
  dueDate: string
  personId: string
  month: string
  selected: boolean
}

export interface ScannerWorkspace {
  version: 1
  sources: ScannerSource[]
  rows: ScannerRow[]
  defaultMonth: string
}

export interface SpreadsheetRow {
  personName: string
  productName: string
  amount: number
  amountPaid: number
  month: string
  installmentTerm?: string
  dueDate?: string
  notes?: string
}

export interface GenericSheetPreview {
  mode: 'generic'
  fileName: string
  sheetName: string
  columns: string[]
  rows: Record<string, unknown>[]
  mapping: Record<string, string>
}

export interface TrackerSheetPreview {
  mode: 'tracker'
  fileName: string
  rows: SpreadsheetRow[]
}

export type WorkbookPreview = GenericSheetPreview | TrackerSheetPreview
