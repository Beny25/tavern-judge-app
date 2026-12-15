import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectChallengeKind, counterTemplates, counterDescriptionOptions } from '../src/counterTemplates.ts'
import { findPlaceholders, fillEvidenceBlanks } from '../src/validation.ts'

test('case #5 item challenge detects item kind and matched-description counter', () => {
  const kind = detectChallengeKind(
    'Test case: item arrived different (gondrong test)',
    'What I received does not match what was promised, so I am asking for my money back in full.',
    'Item condition: different from the listing.',
  )
  assert.equal(kind, 'item')
  const ids = counterTemplates(kind, 'en').map(o => o.id)
  assert.deepEqual(ids, ['matched-description', 'buyer-changed-mind', 'replacement-offered', 'fair-split', 'other'])
})

test('kind detection covers payment, refund, service, agreement, game, split, generic (EN + ID)', () => {
  assert.equal(detectChallengeKind('Payment for work was never sent', 'I am owed', ''), 'payment')
  assert.equal(detectChallengeKind('Refund not issued', 'refund promised', ''), 'refund')
  assert.equal(detectChallengeKind('Pembayaran kerja tidak pernah dikirim', 'saya berhak', ''), 'payment')
  assert.equal(detectChallengeKind('Barang datang beda dari yang dijanjikan', 'mau refund', ''), 'item')
  assert.equal(detectChallengeKind('Service was not done as agreed', '', ''), 'service')
  assert.equal(detectChallengeKind('A clear promise was broken', 'kesepakatan', ''), 'agreement')
  assert.equal(detectChallengeKind('Community rule was applied unfairly', 'moderator', ''), 'game')
  assert.equal(detectChallengeKind('Shared cost was not split fairly', 'biaya bersama', ''), 'split')
  assert.equal(detectChallengeKind('Who paid for the tavern round?', 'a story', 'some proof'), 'generic')
})

test('counter templates are bilingual, editable, and end with Other', () => {
  for (const kind of ['item', 'payment', 'refund', 'service', 'agreement', 'game', 'split', 'generic'] as const) {
    const en = counterTemplates(kind, 'en')
    const id = counterTemplates(kind, 'id')
    assert.equal(en.at(-1)?.id, 'other', kind)
    assert.equal(id.at(-1)?.label, '✍️ Lainnya — tulis sendiri', kind)
    assert.equal(en.length, id.length, kind)
    for (const o of en.slice(0, -1)) assert.ok(o.text.length > 20, `${kind}/${o.id}`)
  }
  assert.match(counterTemplates('payment', 'en')[0].label, /already sent/)
  assert.match(counterTemplates('refund', 'id')[0].label, /sudah dikirim/)
})

test('evidence description options follow the selected counter template', () => {
  const item = counterTemplates('item', 'en')[0]
  assert.deepEqual(counterDescriptionOptions(item.evidenceSet, 'en').map(o => o.label), [
    'Listing / description proof', 'Delivery proof', 'Buyer messages', 'Offer I made',
    '✍️ Other — write my own',
  ])
  const paid = counterTemplates('payment', 'en')[0]
  assert.equal(counterDescriptionOptions(paid.evidenceSet, 'en')[0].label, 'Payment sent proof')
  // Switching counter template swaps the option list (no stale selection).
  const itemIds = counterDescriptionOptions(item.evidenceSet, 'en').map(o => o.id)
  const paidIds = counterDescriptionOptions(paid.evidenceSet, 'en').map(o => o.id)
  assert.deepEqual(itemIds.filter(id => id !== 'other' && paidIds.includes(id)), [])
  assert.deepEqual(counterDescriptionOptions('other', 'id'),
    [{ id: 'other', label: '✍️ Lainnya — tulis sendiri', text: '' }])
})

test('description blanks are guarded, [date]/[amount] auto-fill from fields', () => {
  const paid = counterTemplates('payment', 'en')[0]
  const proof = counterDescriptionOptions(paid.evidenceSet, 'en')[0]
  assert.ok(findPlaceholders(proof.text).includes('[amount]'))
  const filled = fillEvidenceBlanks(proof.text, { amount: '1 GEN', date: '2026-12-15', reference: '', description: '' })
  assert.match(filled.text, /Payment of 1 GEN sent on 2026-12-15/)
  // Remaining blanks still block submit via the placeholder guard.
  assert.ok(findPlaceholders(filled.text).length > 0)
  const idProof = counterDescriptionOptions(paid.evidenceSet, 'id')[0]
  const idFilled = fillEvidenceBlanks(idProof.text, { amount: '1 GEN', date: '2026-12-15', reference: '0xabc', description: '' })
  assert.match(idFilled.text, /Pembayaran 1 GEN dikirim pada 2026-12-15/)
  assert.match(idFilled.text, /Referensi: 0xabc/)
})
