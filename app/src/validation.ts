// Template placeholder guard (Vanilla feedback, Case #3): bracket tokens
// like [amount], [date], [hash or number], [describe] are fill-in blanks
// from templates. They must never reach the contract as real evidence.

export function findPlaceholders(text: string): string[] {
  if (!text) return []
  // [token] not followed by '(' so markdown links [text](url) stay legal.
  const matches = text.match(/\[[^\]\n]{1,80}\](?!\()/g) || []
  return [...new Set(matches)]
}

export const hasPlaceholders = (text: string): boolean => findPlaceholders(text).length > 0

export type ReceiptFields = {
  amount: string
  date: string
  reference: string
  description: string
}

// Amount + date + description are required; the transaction reference is
// optional and omitted cleanly when empty — never a placeholder.
export function missingReceiptFields(f: ReceiptFields): string[] {
  const missing: string[] = []
  if (!f.amount.trim()) missing.push('amount')
  if (!f.date.trim()) missing.push('date')
  if (!f.description.trim()) missing.push('description')
  return missing
}

export function composeReceiptEvidence(f: ReceiptFields, lang: 'en' | 'id'): string {
  const L = lang === 'id'
    ? { amount: 'Jumlah', date: 'Tanggal', reference: 'Referensi transaksi', description: 'Deskripsi' }
    : { amount: 'Amount', date: 'Date', reference: 'Transaction reference', description: 'Description' }
  const lines: string[] = []
  if (f.amount.trim()) lines.push(`${L.amount}: ${f.amount.trim()}`)
  if (f.date.trim()) lines.push(`${L.date}: ${f.date.trim()}`)
  if (f.reference.trim()) lines.push(`${L.reference}: ${f.reference.trim()}`)
  if (f.description.trim()) lines.push(`${L.description}: ${f.description.trim()}`)
  return lines.join('\n')
}
