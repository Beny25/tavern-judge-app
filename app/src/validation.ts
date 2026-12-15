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

// --- Auto-fill sync between structured fields and evidence text ---
// Vanilla bug 15 Des: date filled in the Receipt fields disappeared when
// switching to the Chat agreement template, and the [date] blanks in the
// evidence text never filled themselves. Structured amount/date/reference
// now live-sync into [amount]/[jumlah], [date]/[tanggal] and
// [hash or number]/[hash atau nomor] blanks, and survive template changes.
// Positions of auto-inserted values are tracked so editing a field updates
// exactly the spots it filled, not some other "1" elsewhere in the text.

export type FillField = 'amount' | 'date' | 'reference'
export type AutoFill = { value: string; positions: number[] }
export type AutoFills = Record<FillField, AutoFill>

export const emptyAutoFills = (): AutoFills => ({
  amount: { value: '', positions: [] },
  date: { value: '', positions: [] },
  reference: { value: '', positions: [] },
})

const BLANK_TOKENS: Record<FillField, string[]> = {
  amount: ['[amount]', '[jumlah]'],
  date: ['[date]', '[tanggal]'],
  reference: ['[hash or number]', '[hash atau nomor]'],
}
const BLANK_RE: Record<FillField, RegExp> = {
  amount: /\[(?:amount|jumlah)\]/gi,
  date: /\[(?:date|tanggal)\]/gi,
  reference: /\[(?:hash or number|hash atau nomor)\]/gi,
}

// Which structured field a placeholder token belongs to, if any — lets the
// guard message point at the exact field instead of just the bracket.
export function blankFieldFor(token: string): FillField | null {
  const t = token.toLowerCase()
  for (const field of Object.keys(BLANK_TOKENS) as FillField[]) {
    if (BLANK_TOKENS[field].includes(t)) return field
  }
  return null
}

// Local calendar day (WIB for Vanilla), not UTC — the picker defaults to
// today, the day the case is opened, editable for another day.
export function todayLocalISO(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function fillTokens(text: string, field: FillField, value: string): { text: string; positions: number[]; tokenStarts: number[]; tokenLengths: number[] } {
  if (!value) return { text, positions: [], tokenStarts: [], tokenLengths: [] }
  const positions: number[] = []
  const tokenStarts: number[] = []
  const tokenLengths: number[] = []
  let out = ''
  let last = 0
  for (const m of text.matchAll(BLANK_RE[field])) {
    out += text.slice(last, m.index)
    positions.push(out.length)
    tokenStarts.push(m.index)
    tokenLengths.push(m[0].length)
    out += value
    last = m.index + m[0].length
  }
  out += text.slice(last)
  return { text: out, positions, tokenStarts, tokenLengths }
}

// Fill every amount/date/reference blank in template text from the
// structured fields. Other blanks (quotes, describe…) stay for the user.
export function fillEvidenceBlanks(text: string, f: ReceiptFields): { text: string; auto: AutoFills } {
  const auto = emptyAutoFills()
  for (const field of ['amount', 'date', 'reference'] as FillField[]) auto[field].value = f[field].trim()
  // Single pass so recorded positions are exact in the final text.
  const anyBlank = /\[(?:amount|jumlah|date|tanggal|hash or number|hash atau nomor)\]/gi
  let out = ''
  let last = 0
  for (const m of text.matchAll(anyBlank)) {
    const field = blankFieldFor(m[0])!
    const value = auto[field].value
    out += text.slice(last, m.index)
    if (value) {
      auto[field].positions.push(out.length)
      out += value
    } else {
      out += m[0]
    }
    last = m.index + m[0].length
  }
  out += text.slice(last)
  return { text: out, auto }
}

// Live-sync one structured field into evidence text: update the spots it
// previously filled, fill any remaining blanks, and revert to the blank
// token when the field is cleared so the guard can point back at it.
export function syncEvidenceField(
  text: string,
  field: FillField,
  auto: AutoFill,
  nextRaw: string,
  blankToken: string,
): { text: string; auto: AutoFill } {
  const next = nextRaw.trim()
  let out = text
  const positions: number[] = []
  if (auto.value && auto.positions.length) {
    const replacement = next || blankToken
    const delta = replacement.length - auto.value.length
    // Descending order: earlier positions stay valid while we edit.
    const sorted = [...auto.positions].sort((a, b) => b - a)
    const kept: number[] = []
    for (const pos of sorted) {
      let idx = out.startsWith(auto.value, pos) ? pos : -1
      if (idx === -1) {
        // Text was edited around the auto-filled spot; take the nearest
        // remaining occurrence of the old value.
        let best = -1
        let from = 0
        while (true) {
          const i = out.indexOf(auto.value, from)
          if (i === -1) break
          if (best === -1 || Math.abs(i - pos) < Math.abs(best - pos)) best = i
          from = i + 1
        }
        idx = best
      }
      if (idx === -1) continue
      out = out.slice(0, idx) + replacement + out.slice(idx + auto.value.length)
      kept.push(idx)
    }
    if (next) {
      // Recompute final positions with shifts from earlier replacements.
      const asc = kept.sort((a, b) => a - b)
      asc.forEach((idx, i) => positions.push(idx + delta * i))
    }
  }
  if (next) {
    const filled = fillTokens(out, field, next)
    out = filled.text
    // Token fills shift recorded positions after them (original coords).
    const adjusted = positions.map(p => p + filled.tokenStarts.reduce(
      (sum, start, i) => sum + (start < p ? next.length - filled.tokenLengths[i] : 0), 0))
    return { text: out, auto: { value: next, positions: [...adjusted, ...filled.positions].sort((a, b) => a - b) } }
  }
  return { text: out, auto: { value: '', positions: [] } }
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
