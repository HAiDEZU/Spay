import type { ExtractedItem } from '../types'
import { makeId, toIsoDate } from './utils'

interface GeminiItem {
  productName?: string
  amount?: number
  installmentTerm?: string
  dueDate?: string
}

export const parseScreenshotWithGemini = async (
  imageDataUrl: string,
  apiKey: string,
  model: string,
): Promise<ExtractedItem[]> => {
  if (!apiKey.trim()) throw new Error('Add a Gemini API key to use automatic extraction.')
  const match = imageDataUrl.match(/^data:(.*?);base64,(.*)$/)
  if (!match) throw new Error('The image could not be prepared for extraction.')

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey.trim(),
    },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          {
            text: `Read this Shopee, SPayLater, or BNPL payment-list screenshot row by row.
Extract only purchasable payment rows that show both a product or order name and an individual peso amount.
Rules:
- Product name: transcribe the visible row name without adding missing words. Remove only a leading installment marker such as [1/3], [2/3], or [3/3].
- Amount: use the peso amount on that same row. Never use a section total or grand total.
- Installment term: preserve a leading marker as 1/3, 2/3, or 3/3. Leave it empty for ordinary BNPL rows.
- Ignore page titles, section labels such as BNPL or Installment, buttons, status bars, totals, and navigation text.
- Include partially truncated product names exactly as visible; do not guess the hidden ending.
- Return an empty date when no row-level date is visible.
- Do not merge adjacent rows and do not invent rows.`,
          },
          { inlineData: { mimeType: match[1], data: match[2] } },
        ],
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  productName: { type: 'string' },
                  amount: { type: 'number' },
                  installmentTerm: { type: 'string' },
                  dueDate: { type: 'string', description: 'ISO date when visible, otherwise empty' },
                },
                required: ['productName', 'amount', 'installmentTerm', 'dueDate'],
                additionalProperties: false,
              },
            },
          },
          required: ['items'],
          additionalProperties: false,
        },
      },
    }),
  })

  const payload = await response.json()
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Gemini returned ${response.status}.`)
  }
  const text = payload?.candidates?.[0]?.content?.parts?.find((part: { text?: string }) => part.text)?.text
  if (!text) throw new Error('Gemini returned no extracted items.')
  const parsed = JSON.parse(text) as { items?: GeminiItem[] }
  return (parsed.items ?? [])
    .filter((item) => item.productName && Number(item.amount) > 0)
    .map((item) => ({
      id: makeId('extracted'),
      productName: String(item.productName).trim(),
      amount: Math.round(Number(item.amount) * 100) / 100,
      installmentTerm: String(item.installmentTerm ?? '').trim(),
      dueDate: toIsoDate(item.dueDate),
      personId: '',
    }))
}

export const compressImage = (file: File, maxDimension = 1800): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onerror = () => reject(new Error('The image could not be read.'))
  reader.onload = () => {
    const image = new Image()
    image.onerror = () => reject(new Error('The image format is not supported.'))
    image.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      if (!context) return reject(new Error('Image processing is unavailable.'))
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    image.src = String(reader.result)
  }
  reader.readAsDataURL(file)
})
