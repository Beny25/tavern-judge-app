import { test } from 'node:test'
import assert from 'node:assert/strict'
import { descriptionSetFor, descriptionOptions } from '../src/descriptionTemplates.ts'
import { findPlaceholders } from '../src/validation.ts'

const labels = (category: string, claim: string, lang: 'en' | 'id' = 'en') =>
  descriptionOptions(category, claim, lang).map(o => o.label)

test('item arrived different maps to item sections', () => {
  assert.equal(descriptionSetFor('delivery', ''), 'item')
  assert.deepEqual(labels('delivery', ''), [
    'Item condition', 'Promised specification', 'Delivery details', 'Seller communication',
    '✍️ Other — write my own',
  ])
})

test('payment for work never sent maps to work sections', () => {
  assert.equal(descriptionSetFor('payment', 'owed'), 'work')
  assert.deepEqual(labels('payment', 'owed').slice(0, 4), [
    'Work completed', 'Delivery date', 'Agreed payment', 'Payment status',
  ])
})

test('refund claim maps to refund sections for any category', () => {
  assert.equal(descriptionSetFor('delivery', 'refund'), 'refund')
  assert.equal(descriptionSetFor('payment', 'refund'), 'refund')
  assert.deepEqual(labels('delivery', 'refund').slice(0, 4), [
    'Refund agreement', 'Refund amount', 'Request date', 'Seller response',
  ])
})

test('payment not received maps to payment sections', () => {
  assert.equal(descriptionSetFor('payment', ''), 'payment')
  assert.deepEqual(labels('payment', '').slice(0, 4), [
    'Expected amount', 'Payment date', 'Recipient', 'Transaction status',
  ])
})

test('other category is free typing only', () => {
  assert.deepEqual(descriptionOptions('other', 'refund', 'en'),
    [{ id: 'other', label: '✍️ Other — write my own', text: '' }])
  assert.deepEqual(labels('other', '', 'id'), ['✍️ Lainnya — tulis sendiri'])
})

test('every category has its own set, no carry-over between cases', () => {
  const sets = ['payment', 'delivery', 'service', 'agreement', 'game', 'split']
    .map(c => descriptionSetFor(c, ''))
  assert.equal(new Set(sets).size, sets.length)
  // Switching template yields a disjoint option list (ids differ),
  // so a stale selection cannot survive the reset.
  const itemIds = descriptionOptions('delivery', '', 'en').map(o => o.id)
  const workIds = descriptionOptions('payment', 'owed', 'en').map(o => o.id)
  assert.deepEqual(itemIds.filter(id => id !== 'other' && workIds.includes(id)), [])
})

test('bilingual labels and editable section text with guarded blanks', () => {
  const id = descriptionOptions('delivery', '', 'id')
  assert.equal(id[0].label, 'Kondisi barang')
  assert.match(id[0].text, /^Kondisi barang: \[/)
  // Section blanks are placeholders: guard blocks submit until filled.
  for (const o of descriptionOptions('payment', 'owed', 'en')) {
    if (o.id !== 'other') assert.ok(findPlaceholders(o.text).length > 0, o.id)
  }
})

test('no template chosen yet keeps generic descriptions', () => {
  assert.equal(descriptionSetFor('', ''), 'generic')
  assert.ok(labels('', '').includes('Goods paid for, never arrived'))
})
