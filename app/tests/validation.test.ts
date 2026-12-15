import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findPlaceholders, hasPlaceholders, missingReceiptFields, composeReceiptEvidence } from '../src/validation.ts'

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
