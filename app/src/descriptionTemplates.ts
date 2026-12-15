// Evidence description options follow the selected case template
// (Vanilla spec, 15 Des 2026): choosing a category / claim template
// swaps the description dropdown to sections relevant to that case,
// and changing the template resets the previous description so nothing
// carries over from an earlier case. "Other" is always free typing.
// Filled sections keep [bracket] blanks on purpose: the placeholder
// guard blocks submission until each blank is replaced with real detail.

import type { Lang } from './i18n'

export type DescriptionOption = { id: string; label: string; text: string }

type Localized = { label: Record<Lang, string>; text: Record<Lang, string> }
type SetName = 'item' | 'work' | 'refund' | 'payment' | 'service' | 'agreement' | 'game' | 'split' | 'generic' | 'other'

const opt = (id: string, enLabel: string, idLabel: string, enText: string, idText: string): [string, Localized] =>
  [id, { label: { en: enLabel, id: idLabel }, text: { en: enText, id: idText } }]

const OTHER: Localized = {
  label: { en: '✍️ Other — write my own', id: '✍️ Lainnya — tulis sendiri' },
  text: { en: '', id: '' },
}

const SETS: Record<SetName, [string, Localized][]> = {
  // Item arrived different from what was promised
  item: [
    opt('item-condition', 'Item condition', 'Kondisi barang',
      'Item condition: [describe what actually arrived, including damage or differences]',
      'Kondisi barang: [jelaskan barang yang benar-benar datang, termasuk kerusakan atau perbedaannya]'),
    opt('promised-spec', 'Promised specification', 'Spesifikasi yang dijanjikan',
      'Promised specification: [quote the listing or seller promise]',
      'Spesifikasi yang dijanjikan: [kutip listing atau janji penjual]'),
    opt('delivery-details', 'Delivery details', 'Detail pengiriman',
      'Delivery details: [order date, courier, tracking status, arrival date]',
      'Detail pengiriman: [tanggal order, kurir, status tracking, tanggal sampai]'),
    opt('seller-communication', 'Seller communication', 'Komunikasi dengan penjual',
      'Seller communication: [dates and what the seller replied, or "no reply"]',
      'Komunikasi dengan penjual: [tanggal dan balasan penjual, atau "tidak ada balasan"]'),
  ],
  // Payment for work was never sent
  work: [
    opt('work-completed', 'Work completed', 'Pekerjaan selesai',
      'Work completed: [what was delivered and where it can be seen]',
      'Pekerjaan selesai: [apa yang diserahkan dan di mana bisa dilihat]'),
    opt('delivery-date', 'Delivery date', 'Tanggal penyerahan',
      'Delivery date: [date the work was handed over]',
      'Tanggal penyerahan: [tanggal pekerjaan diserahkan]'),
    opt('agreed-payment', 'Agreed payment', 'Pembayaran yang disepakati',
      'Agreed payment: [amount and deadline that were agreed]',
      'Pembayaran yang disepakati: [jumlah dan deadline yang disepakati]'),
    opt('payment-status', 'Payment status', 'Status pembayaran',
      'Payment status: [reminders sent, replies received, amount still unpaid]',
      'Status pembayaran: [pengingat yang dikirim, balasan yang diterima, jumlah yang belum dibayar]'),
  ],
  // Refund not issued
  refund: [
    opt('refund-agreement', 'Refund agreement', 'Kesepakatan refund',
      'Refund agreement: [quote where the refund was promised]',
      'Kesepakatan refund: [kutip bagian refund dijanjikan]'),
    opt('refund-amount', 'Refund amount', 'Jumlah refund',
      'Refund amount: [amount promised back and how it would be sent]',
      'Jumlah refund: [jumlah yang dijanjikan kembali dan cara pengirimannya]'),
    opt('request-date', 'Request date', 'Tanggal permintaan',
      'Request date: [date the refund was requested and deadline given]',
      'Tanggal permintaan: [tanggal refund diminta dan deadline yang diberikan]'),
    opt('seller-response', 'Seller response', 'Respons penjual',
      'Seller response: [what the seller answered, or "no reply"]',
      'Respons penjual: [jawaban penjual, atau "tidak ada balasan"]'),
  ],
  // Payment not received (generic money owed)
  payment: [
    opt('expected-amount', 'Expected amount', 'Jumlah yang diharapkan',
      'Expected amount: [amount that should have arrived]',
      'Jumlah yang diharapkan: [jumlah yang seharusnya sampai]'),
    opt('payment-date', 'Payment date', 'Tanggal pembayaran',
      'Payment date: [date the payment was due or claimed sent]',
      'Tanggal pembayaran: [tanggal pembayaran jatuh tempo atau diklaim terkirim]'),
    opt('recipient', 'Recipient', 'Penerima',
      'Recipient: [wallet or account that should have received it]',
      'Penerima: [wallet atau akun yang seharusnya menerimanya]'),
    opt('transaction-status', 'Transaction status', 'Status transaksi',
      'Transaction status: [hash if any, and what the explorer or bank shows]',
      'Status transaksi: [hash kalau ada, dan yang ditunjukkan explorer atau bank]'),
  ],
  service: [
    opt('agreed-scope', 'Agreed scope', 'Lingkup yang disepakati',
      'Agreed scope: [list what the service was supposed to include]',
      'Lingkup yang disepakati: [daftar isi layanan yang seharusnya]'),
    opt('service-deadline', 'Deadline', 'Deadline',
      'Deadline: [agreed deadline and actual delivery date]',
      'Deadline: [deadline yang disepakati dan tanggal penyerahan sebenarnya]'),
    opt('delivered-result', 'What was delivered', 'Yang diserahkan',
      'What was delivered: [describe the result and how it differs]',
      'Yang diserahkan: [jelaskan hasilnya dan bedanya]'),
    opt('change-messages', 'Messages about changes', 'Pesan soal perubahan',
      'Messages about changes: [dates and key lines]',
      'Pesan soal perubahan: [tanggal dan baris kuncinya]'),
  ],
  agreement: [
    opt('agreement-terms', 'The agreement', 'Kesepakatannya',
      'The agreement: [quote the exact promise]',
      'Kesepakatannya: [kutip janji persisnya]'),
    opt('my-side-done', 'My side done', 'Bagian saya selesai',
      'My side done: [what I did and on which date]',
      'Bagian saya selesai: [apa yang saya lakukan dan tanggalnya]'),
    opt('their-side-due', 'Their side due', 'Bagian mereka jatuh tempo',
      'Their side due: [what they owed and by when]',
      'Bagian mereka jatuh tempo: [apa kewajiban mereka dan kapan]'),
    opt('what-happened', 'What happened instead', 'Yang terjadi malah',
      'What happened instead: [describe how the promise was broken]',
      'Yang terjadi malah: [jelaskan bagaimana janji itu dilanggar]'),
  ],
  game: [
    opt('written-rule', 'Written rule', 'Aturan tertulis',
      'Written rule: [quote the rule]',
      'Aturan tertulis: [kutip aturannya]'),
    opt('incident', 'What happened', 'Yang terjadi',
      'What happened: [describe the incident with dates]',
      'Yang terjadi: [jelaskan kejadiannya dengan tanggal]'),
    opt('similar-cases', 'Similar cases', 'Kasus serupa',
      'Similar cases treated differently: [examples]',
      'Kasus serupa diperlakukan beda: [contoh]'),
    opt('moderator-response', 'Moderator response', 'Respons moderator',
      'Moderator response: [what the mods answered, or "no reply"]',
      'Respons moderator: [jawaban moderator, atau "tidak ada balasan"]'),
  ],
  split: [
    opt('total-cost', 'Total cost', 'Total biaya',
      'Total cost: [full amount and what it was for]',
      'Total biaya: [jumlah penuh dan untuk apa]'),
    opt('my-share', 'My share', 'Bagian saya',
      'My share should be: [fair share and how it was agreed]',
      'Bagian saya seharusnya: [bagian yang adil dan cara menyepakatinya]'),
    opt('paid-amount', 'I actually paid', 'Saya benar-benar membayar',
      'I actually paid: [amount covered and receipt date]',
      'Saya benar-benar membayar: [jumlah yang ditalangi dan tanggal struk]'),
    opt('repayment-status', 'Repayment status', 'Status pengembalian',
      'Repayment status: [difference still owed and reminders sent]',
      'Status pengembalian: [selisih yang masih terutang dan pengingat yang dikirim]'),
  ],
  // No case template chosen yet: the original generic descriptions.
  generic: [
    opt('never-arrived', 'Goods paid for, never arrived', 'Barang sudah dibayar, tidak pernah sampai',
      'Payment for goods that never arrived.',
      'Pembayaran barang yang tidak pernah sampai.'),
    opt('different', 'Item arrived different from promised', 'Barang datang beda dari yang dijanjikan',
      'Payment for an item that arrived different from what was promised.',
      'Pembayaran barang yang datang beda dari yang dijanjikan.'),
    opt('service-not-delivered', 'Service not delivered as agreed', 'Layanan tidak diserahkan sesuai kesepakatan',
      'Payment for a service that was not delivered as agreed.',
      'Pembayaran layanan yang tidak diserahkan sesuai kesepakatan.'),
    opt('refund-never-sent', 'Refund promised, never sent', 'Refund dijanjikan, tidak pernah dikirim',
      'A refund was promised but never sent.',
      'Refund dijanjikan tapi tidak pernah dikirim.'),
    opt('shared-cost', 'Shared cost I covered', 'Biaya bersama yang saya talangi',
      'Shared cost I covered for both of us; the other share was never returned.',
      'Biaya bersama yang saya talangi untuk kami berdua; bagian pihak lain tidak pernah kembali.'),
  ],
  other: [],
}

// Which description set a category + claim-template pair maps to.
// A refund claim always wins (refund sections); "Other" category is
// free typing only; payment splits into work-never-paid (owed claim)
// vs generic payment-not-received.
export function descriptionSetFor(category: string, claim: string): SetName {
  if (category === 'other') return 'other'
  if (claim === 'refund') return 'refund'
  switch (category) {
    case 'delivery': return 'item'
    case 'payment': return claim === 'owed' ? 'work' : 'payment'
    case 'service': return 'service'
    case 'agreement': return 'agreement'
    case 'game': return 'game'
    case 'split': return 'split'
    default: return 'generic'
  }
}

export function descriptionOptions(category: string, claim: string, lang: Lang): DescriptionOption[] {
  const set = SETS[descriptionSetFor(category, claim)]
  return [
    ...set.map(([id, o]) => ({ id, label: o.label[lang], text: o.text[lang] })),
    { id: 'other', label: OTHER.label[lang], text: '' },
  ]
}
