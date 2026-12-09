import type { ExtractedItem } from '../types'
import { makeId } from './utils'

interface LocalOcrProgress {
  sourceId: string
  status: string
  progress: number
}

interface OcrWord {
  text: string
  confidence: number
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

interface OcrLine {
  text: string
  confidence: number
  bbox: { x0: number; y0: number; x1: number; y1: number }
  words?: OcrWord[]
}

interface OcrPage {
  text?: string
  blocks?: Array<{
    paragraphs?: Array<{
      lines?: OcrLine[]
    }>
  }> | null
}

interface PreparedImage {
  canvas: HTMLCanvasElement
  priceCanvas: HTMLCanvasElement
  dividers: number[]
  nameColumnRight: number
}

interface PriceCandidate {
  amount: number
  y: number
}

const termPattern = /[\[(]?\s*([1-9])\s*[\/|]\s*([1-9]\d?)\s*[\])]?/
const ignoredNamePattern = /(?:bill details|convert bnpl|\bbnpl\b|\binstallments?\b)/i

const normalizeOcrDigits = (value: string) => value
  .replace(/[Oo]/g, '0')
  .replace(/[Il|]/g, '1')
  .replace(',', '.')

const readAmount = (text: string) => {
  const decimalMatches = [...text.matchAll(/([0-9OoIl|]{1,5}[.,][0-9OoIl|]{1,2})/g)]
  const decimal = decimalMatches[decimalMatches.length - 1]?.[1]
  if (decimal) {
    const amount = Number(normalizeOcrDigits(decimal))
    if (Number.isFinite(amount) && amount > 0 && amount < 100000) return Math.round(amount * 100) / 100
  }

  const currencyDigits = text.match(/(?:₱|php|p|£|f)\s*([0-9OoIl|]{3,6})(?!\d)/i)?.[1]
  if (currencyDigits) {
    const normalized = normalizeOcrDigits(currencyDigits)
    const amount = Number(`${normalized.slice(0, -2)}.${normalized.slice(-2)}`)
    if (Number.isFinite(amount) && amount > 0 && amount < 100000) return Math.round(amount * 100) / 100
  }
  return 0
}

const getInstallmentTerm = (value: string) => {
  const match = value.match(termPattern)
  return match ? `${match[1]}/${match[2]}` : ''
}

const cleanProductName = (value: string) => value
  .replace(termPattern, ' ')
  .replace(/(?:₱|php|£|₽)\s*[0-9OoIl|]{1,6}(?:[.,][0-9OoIl|]{1,2})?\s*[>»›]?/ig, ' ')
  .replace(/\b\d{1,5}[.,]\d{1,2}\b/g, ' ')
  .replace(/[>»›]+/g, ' ')
  .replace(/^[^\p{L}\p{N}\[(]+/u, '')
  .replace(/\s+/g, ' ')
  .trim()

const isUsefulProductName = (value: string) => {
  const name = cleanProductName(value)
  return name.length >= 4 && /[\p{L}]{2}/u.test(name) && !ignoredNamePattern.test(name)
}

const flattenLines = (page: OcrPage): OcrLine[] => page.blocks
  ?.flatMap((block) => block.paragraphs?.flatMap((paragraph) => paragraph.lines ?? []) ?? [])
  .filter((line) => line.text.trim()) ?? []

const lineCenterY = (line: OcrLine) => (line.bbox.y0 + line.bbox.y1) / 2

const nameTextFromLine = (line: OcrLine, nameColumnRight: number) => {
  if (line.words?.length) {
    return line.words
      .filter((word) => ((word.bbox.x0 + word.bbox.x1) / 2) < nameColumnRight)
      .map((word) => word.text)
      .join(' ')
  }
  return line.text
}

const priceCandidatesFromLines = (lines: OcrLine[]) => lines
  .map((line) => {
    let amount = readAmount(line.text)
    const normalized = normalizeOcrDigits(line.text).replace(/[^0-9.]/g, '')
    if (amount >= 700 && amount < 800 && /^7\d{2}[.]/.test(normalized)) {
      amount = Math.round(Number(normalized.slice(1)) * 100) / 100
    }
    return { amount, y: lineCenterY(line) }
  })
  .filter((candidate) => candidate.amount > 0)

const findRowInterval = (y: number, dividers: number[]) => {
  for (let index = 0; index < dividers.length - 1; index += 1) {
    if (y >= dividers[index] && y < dividers[index + 1]) return { top: dividers[index], bottom: dividers[index + 1] }
  }
  return { top: 0, bottom: dividers[dividers.length - 1] ?? y + 1 }
}

const parseDividerAwareRows = (
  page: OcrPage,
  pricePage: OcrPage,
  dividers: number[],
  nameColumnRight: number,
  pageHeight: number,
): ExtractedItem[] => {
  const lines = flattenLines(page)
  const priceLines = flattenLines(pricePage)
  const prices = priceCandidatesFromLines(priceLines)
    .filter((candidate) => candidate.y >= pageHeight * 0.075 && candidate.y <= pageHeight * 0.96)
    .sort((a, b) => a.y - b.y)
  const items: ExtractedItem[] = []

  prices.forEach((price, priceIndex) => {
    const row = findRowInterval(price.y, dividers)
    const pricesInRow = prices.filter((candidate) => candidate.y >= row.top && candidate.y < row.bottom)
    const indexInRow = pricesInRow.findIndex((candidate) => candidate === price)
    const top = indexInRow > 0 ? (pricesInRow[indexInRow - 1].y + price.y) / 2 : row.top
    const bottom = indexInRow < pricesInRow.length - 1 ? (price.y + pricesInRow[indexInRow + 1].y) / 2 : row.bottom
    const rowLines = lines.filter((line) => {
      const y = lineCenterY(line)
      return y >= top && y < bottom
    })
    const rawName = rowLines.map((line) => nameTextFromLine(line, nameColumnRight)).join(' ')
    const productName = cleanProductName(rawName)
    if (!isUsefulProductName(productName)) return

    const installmentTerm = getInstallmentTerm(rawName)
    const duplicate = items.some((item) => (
      Math.abs(item.amount - price.amount) < 0.01
      && item.installmentTerm === installmentTerm
      && item.productName.toLowerCase() === productName.toLowerCase()
    ))
    if (duplicate) return

    items.push({
      id: makeId(`extracted-${priceIndex}`),
      productName,
      amount: price.amount,
      installmentTerm,
      dueDate: '',
      personId: '',
    })
  })

  return items
}

const detectHorizontalDividers = (canvas: HTMLCanvasElement) => {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return [0, canvas.height]
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  const xStart = Math.round(canvas.width * 0.03)
  const xEnd = Math.round(canvas.width * 0.97)
  const sampleStep = 3
  const samples = Math.ceil((xEnd - xStart) / sampleStep)
  const candidates: Array<{ y: number; score: number }> = []

  for (let y = 0; y < canvas.height; y += 1) {
    let grayPixels = 0
    let luminanceTotal = 0
    for (let x = xStart; x < xEnd; x += sampleStep) {
      const offset = ((y * canvas.width) + x) * 4
      const r = pixels[offset]
      const g = pixels[offset + 1]
      const b = pixels[offset + 2]
      const luminance = (r * 0.299) + (g * 0.587) + (b * 0.114)
      const chroma = Math.max(r, g, b) - Math.min(r, g, b)
      if (luminance >= 185 && luminance <= 250 && chroma <= 14) {
        grayPixels += 1
        luminanceTotal += luminance
      }
    }
    const ratio = grayPixels / samples
    if (ratio >= 0.68) candidates.push({ y, score: ratio * 300 - (luminanceTotal / Math.max(1, grayPixels)) })
  }

  const dividers: number[] = []
  for (let index = 0; index < candidates.length;) {
    let best = candidates[index]
    let end = index + 1
    while (end < candidates.length && candidates[end].y <= candidates[end - 1].y + 2) {
      if (candidates[end].score > best.score) best = candidates[end]
      end += 1
    }
    if (!dividers.length || best.y - dividers[dividers.length - 1] >= 8) dividers.push(best.y)
    index = end
  }

  if (!dividers.length || dividers[0] > 20) dividers.unshift(0)
  if (canvas.height - dividers[dividers.length - 1] > 20) dividers.push(canvas.height)
  return dividers
}

const prepareImageForOcr = (imageDataUrl: string): Promise<PreparedImage> => new Promise((resolve, reject) => {
  const image = new Image()
  image.onerror = () => reject(new Error('The screenshot could not be prepared for local OCR.'))
  image.onload = () => {
    const source = document.createElement('canvas')
    source.width = image.width
    source.height = image.height
    const sourceContext = source.getContext('2d', { willReadFrequently: true })
    if (!sourceContext) return reject(new Error('Local image processing is unavailable in this browser.'))
    sourceContext.drawImage(image, 0, 0)
    const sourceDividers = detectHorizontalDividers(source)

    const scale = Math.min(2.1, Math.max(1.55, 1550 / image.width))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return reject(new Error('Local image processing is unavailable in this browser.'))
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
      const luminance = (pixels.data[offset] * 0.299) + (pixels.data[offset + 1] * 0.587) + (pixels.data[offset + 2] * 0.114)
      const contrasted = Math.max(0, Math.min(255, ((luminance - 128) * 1.28) + 128))
      pixels.data[offset] = contrasted
      pixels.data[offset + 1] = contrasted
      pixels.data[offset + 2] = contrasted
    }
    context.putImageData(pixels, 0, 0)

    const priceLeft = Math.round(canvas.width * 0.66)
    const priceRight = Math.round(canvas.width * 0.92)
    const priceCanvas = document.createElement('canvas')
    priceCanvas.width = priceRight - priceLeft
    priceCanvas.height = canvas.height
    const priceContext = priceCanvas.getContext('2d')
    if (!priceContext) return reject(new Error('Local price-column processing is unavailable in this browser.'))
    priceContext.fillStyle = '#ffffff'
    priceContext.fillRect(0, 0, priceCanvas.width, priceCanvas.height)
    priceContext.drawImage(canvas, priceLeft, 0, priceCanvas.width, canvas.height, 0, 0, priceCanvas.width, canvas.height)

    resolve({
      canvas,
      priceCanvas,
      dividers: sourceDividers.map((y) => y * scale),
      nameColumnRight: canvas.width * 0.73,
    })
  }
  image.src = imageDataUrl
})

export const createLocalOcrEngine = async (onProgress: (progress: LocalOcrProgress) => void) => {
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  let activeSourceId = 'engine'
  let activePass = 0
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    logger: (message) => onProgress({
      sourceId: activeSourceId,
      status: message.status,
      progress: activeSourceId === 'engine'
        ? Math.max(0, Math.min(1, message.progress || 0))
        : Math.max(0, Math.min(1, (activePass + (message.progress || 0)) / 2)),
    }),
  })

  return {
    recognize: async (sourceId: string, imageDataUrl: string) => {
      activeSourceId = sourceId
      const prepared = await prepareImageForOcr(imageDataUrl)

      activePass = 0
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        tessedit_char_whitelist: '',
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      })
      const page = await worker.recognize(prepared.canvas, { rotateAuto: false }, { text: true, blocks: true })

      activePass = 1
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        tessedit_char_whitelist: 'P0123456789.,',
        preserve_interword_spaces: '1',
      })
      const pricePage = await worker.recognize(prepared.priceCanvas, { rotateAuto: false }, { text: true, blocks: true })

      return parseDividerAwareRows(page.data, pricePage.data, prepared.dividers, prepared.nameColumnRight, prepared.canvas.height)
    },
    terminate: () => worker.terminate(),
  }
}
