import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findPlaceholders, hasPlaceholders, missingReceiptFields, composeReceiptEvidence, fillEvidenceBlanks, syncEvidenceField, blankFieldFor, todayLocalISO } from '../src/validation.ts'

test('detects template placeholders from Case #3 receipt template', () => {
  const text = 'Payment of [amount] on [date], transaction / receipt reference: [hash or number]. What it was for: [describe].'
  assert.deepEqual(findPlaceholders(text), ['[amount]', '[date]', '[hash or number]', '[describe]'])
  assert.equal(hasPlaceholders(text), true)
})

test('dedupes repeated placeholders and ignores markdown links', () => {
  assert.deepEqual(findPlaceholders('[date] and [date] see [proof](https://example.com)'), ['[date]'])
  assert.equal(hasPlaceholders('Paid 1 GEN on 2026-12-15, ref 0xabc'), false)
  assert.deepEqual(findPlaceholders(''), [])
})

test('amount, date, description required; reference optional', () => {
  assert.deepEqual(missingReceiptFields({ amount: '', date: '', reference: '', description: '' }), ['amount', 'date', 'description'])
  assert.deepEqual(missingReceiptFields({ amount: '1 GEN', date: '2026-12-15', reference: '', description: 'Item never arrived' }), [])
})

test('composed evidence omits empty reference, never placeholder text', () => {
  const en = composeReceiptEvidence({ amount: '1 GEN', date: '2026-12-15', reference: '', description: 'Item never arrived' }, 'en')
  assert.equal(en, 'Amount: 1 GEN\nDate: 2026-12-15\nDescription: Item never arrived')
  assert.equal(hasPlaceholders(en), false)
  const id = composeReceiptEvidence({ amount: '1 GEN', date: '2026-12-15', reference: '0xabc', description: 'Barang tidak sampai' }, 'id')
  assert.match(id, /Referensi transaksi: 0xabc/)
})

test('date defaults to local today, editable', () => {
  assert.equal(todayLocalISO(new Date(2026, 11, 15, 23, 59)), '2026-12-15')
  assert.equal(todayLocalISO(new Date(2026, 0, 5, 0, 1)), '2026-01-05')
})

test('chat template: filled amount+date leave only quote blanks, then submit-ready', () => {
  const tpl = 'Agreement in chat on [date]: [quote the key lines]. My part done: [date]. Their reply: [quote or "no reply"]. Amount: [amount].'
  const fields = { amount: '1 GEN', date: '2026-12-15', reference: '', description: '' }
  const { text } = fillEvidenceBlanks(tpl, fields)
  assert.equal(text, 'Agreement in chat on 2026-12-15: [quote the key lines]. My part done: 2026-12-15. Their reply: [quote or "no reply"]. Amount: 1 GEN.')
  assert.deepEqual(findPlaceholders(text), ['[quote the key lines]', '[quote or "no reply"]'])
  const done = text.replace('[quote the key lines]', '"ship tomorrow"').replace('[quote or "no reply"]', '"no reply"')
  assert.equal(hasPlaceholders(done), false)
})

test('indonesian blanks [tanggal]/[jumlah] fill too', () => {
  const { text } = fillEvidenceBlanks('Kesepakatan pada [tanggal], jumlah [jumlah].', { amount: '1 GEN', date: '2026-12-15', reference: '', description: '' })
  assert.equal(text, 'Kesepakatan pada 2026-12-15, jumlah 1 GEN.')
})

test('changing date field live-syncs auto-filled spots only', () => {
  const fields = { amount: '', date: '2026-12-15', reference: '', description: '' }
  const filled = fillEvidenceBlanks('Agreed [date]. Done [date]. Manual note 2026-12-15.', fields)
  const synced = syncEvidenceField(filled.text, 'date', filled.auto.date, '2026-12-10', '[date]')
  assert.equal(synced.text, 'Agreed 2026-12-10. Done 2026-12-10. Manual note 2026-12-15.')
})

test('clearing date reverts auto spots to blank, guard points at date field', () => {
  const filled = fillEvidenceBlanks('Agreed [date].', { amount: '', date: '2026-12-15', reference: '', description: '' })
  const cleared = syncEvidenceField(filled.text, 'date', filled.auto.date, '', '[date]')
  assert.equal(cleared.text, 'Agreed [date].')
  assert.equal(blankFieldFor('[date]'), 'date')
  assert.equal(blankFieldFor('[tanggal]'), 'date')
  assert.equal(blankFieldFor('[jumlah]'), 'amount')
  assert.equal(blankFieldFor('[quote the key lines]'), null)
})

test('amount typing sync does not clobber an earlier same digit', () => {
  const filled = fillEvidenceBlanks('Waited 1 day. Amount agreed: [amount].', { amount: '1', date: '', reference: '', description: '' })
  assert.equal(filled.text, 'Waited 1 day. Amount agreed: 1.')
  const synced = syncEvidenceField(filled.text, 'amount', filled.auto.amount, '12 GEN', '[amount]')
  assert.equal(synced.text, 'Waited 1 day. Amount agreed: 12 GEN.')
})

test('filling amount after template pick fills remaining blanks', () => {
  const filled = fillEvidenceBlanks('Total: [amount]. Mine: [amount].', { amount: '', date: '2026-12-15', reference: '', description: '' })
  const synced = syncEvidenceField(filled.text, 'amount', filled.auto.amount, '2 GEN', '[amount]')
  assert.equal(synced.text, 'Total: 2 GEN. Mine: 2 GEN.')
})
