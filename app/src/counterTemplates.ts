// Party B counter-claim templates (Vanilla request, 15 Des 2026):
// the accept form used to be two empty textareas. Now the counter-claim
// dropdown adapts to the challenge being accepted — the case kind is
// detected from Party A's title/claim/evidence (EN + ID keywords) — and
// the evidence description dropdown follows the chosen counter template,
// same mapping pattern as Party A. "Other" is always free typing.
// Filled text keeps [bracket] blanks on purpose: the placeholder guard
// blocks submission until each blank is replaced with real detail, and
// [date]/[tanggal] + [amount]/[jumlah] auto-fill from structured fields.

import type { Lang } from './i18n'

export type ChallengeKind = 'item' | 'payment' | 'refund' | 'service' | 'agreement' | 'game' | 'split' | 'generic'
export type CounterTemplate = { id: string; label: string; text: string; evidenceSet: string }
export type CounterDescriptionOption = { id: string; label: string; text: string }

type Localized = { label: Record<Lang, string>; text: Record<Lang, string> }
type CounterDef = { id: string; evidenceSet: string; label: Record<Lang, string>; text: Record<Lang, string> }

const OTHER: Localized = {
  label: { en: '✍️ Other — write my own', id: '✍️ Lainnya — tulis sendiri' },
  text: { en: '', id: '' },
}

export const KIND_LABELS: Record<ChallengeKind, Record<Lang, string>> = {
  item: { en: '📦 Item / delivery problem', id: '📦 Masalah barang / pengiriman' },
  payment: { en: '💸 Payment dispute', id: '💸 Sengketa pembayaran' },
  refund: { en: '↩️ Refund dispute', id: '↩️ Sengketa refund' },
  service: { en: '🛠️ Service dispute', id: '🛠️ Sengketa layanan' },
  agreement: { en: '🤝 Broken agreement', id: '🤝 Kesepakatan dilanggar' },
  game: { en: '🎮 Game / community dispute', id: '🎮 Sengketa game / komunitas' },
  split: { en: '🧾 Shared cost', id: '🧾 Biaya bersama' },
  generic: { en: '⚖️ General dispute', id: '⚖️ Sengketa umum' },
}

// Keyword detection over Party A's title + claim + evidence. Order
// matters: an item case asking for a refund is still an item case
// (counter: matched description / replacement), and a shared-cost case
// mentions payment without being a payment case.
const KIND_KEYWORDS: [ChallengeKind, string[]][] = [
  ['split', ['shared cost', 'split a', 'split the', 'biaya bersama', 'bagi biaya', 'talangi', 'patungan']],
  ['game', ['game', 'community rule', 'aturan komunitas', 'moderator', 'komunitas']],
  ['item', ['item arrived', 'item / delivery', 'barang datang', 'barang beda', 'delivery problem', 'masalah barang', 'paket', 'arrived different', 'what was promised', 'yang dijanjikan', 'listing']],
  ['refund', ['refund', 'uang kembali', 'pengembalian dana', 'money back']],
  ['service', ['service was', 'service not', 'layanan', 'jasa', 'scope']],
  ['payment', ['payment', 'pembayaran', 'never sent', 'tidak pernah dikirim', 'belum dibayar', 'owed', 'upah', 'gaji']],
  ['agreement', ['promise', 'janji', 'agreement', 'kesepakatan']],
]

export function detectChallengeKind(title: string, claim: string, evidence: string): ChallengeKind {
  const hay = `${title}\n${claim}\n${evidence}`.toLowerCase()
  for (const [kind, words] of KIND_KEYWORDS) {
    if (words.some(w => hay.includes(w))) return kind
  }
  return 'generic'
}

const def = (id: string, evidenceSet: string, enLabel: string, idLabel: string, enText: string, idText: string): CounterDef =>
  ({ id, evidenceSet, label: { en: enLabel, id: idLabel }, text: { en: enText, id: idText } })

const COUNTERS: Record<ChallengeKind, CounterDef[]> = {
  item: [
    def('matched-description', 'counter-item', 'Item matched the description', 'Barang sesuai deskripsi',
      'The item I sent matches the listing description exactly. What arrived is what was promised, so there is no basis for a refund.',
      'Barang yang saya kirim persis sesuai deskripsi listing. Yang datang adalah yang dijanjikan, jadi tidak ada dasar untuk refund.'),
    def('buyer-changed-mind', 'counter-item', 'Buyer changed their mind', 'Pembeli berubah pikiran',
      'The item arrived as described; the buyer simply changed their mind. Our agreement never promised a refund for a change of mind.',
      'Barang datang sesuai deskripsi; pembeli hanya berubah pikiran. Kesepakatan kami tidak pernah menjanjikan refund karena berubah pikiran.'),
    def('replacement-offered', 'counter-item', 'Replacement / fix was offered', 'Pengganti / perbaikan sudah ditawarkan',
      'When the problem was reported I offered a replacement or a fix, and that offer was refused. A full refund on top of that is not fair.',
      'Saat masalah dilaporkan saya menawarkan pengganti atau perbaikan, dan tawaran itu ditolak. Refund penuh di atas itu tidak adil.'),
  ],
  payment: [
    def('payment-sent', 'payment-sent', 'Payment was already sent', 'Pembayaran sudah dikirim',
      'The payment was already sent in full on the agreed date. The claim that nothing arrived is not correct.',
      'Pembayaran sudah dikirim penuh pada tanggal yang disepakati. Klaim bahwa tidak ada yang sampai itu tidak benar.'),
    def('work-not-delivered', 'counter-work', 'Work was not delivered as agreed', 'Pekerjaan tidak diserahkan sesuai kesepakatan',
      'Payment was withheld because the work was not delivered as agreed. I should not pay in full for work that did not match the agreement.',
      'Pembayaran ditahan karena pekerjaan tidak diserahkan sesuai kesepakatan. Saya tidak seharusnya membayar penuh untuk pekerjaan yang tidak sesuai kesepakatan.'),
    def('amount-not-agreed', 'counter-work', 'Amount claimed was never agreed', 'Jumlah yang diklaim tidak pernah disepakati',
      'The amount claimed is higher than what we agreed. I am ready to pay the agreed amount, not the inflated one.',
      'Jumlah yang diklaim lebih tinggi dari yang kami sepakati. Saya siap membayar jumlah yang disepakati, bukan yang digelembungkan.'),
  ],
  refund: [
    def('refund-already-issued', 'refund-sent', 'Refund already issued', 'Refund sudah dikirim',
      'The refund was already issued in full. Asking for it again would mean being paid twice.',
      'Refund sudah dikirim penuh. Memintanya lagi berarti dibayar dua kali.'),
    def('refund-not-agreed', 'counter-refund', 'Refund was never agreed', 'Refund tidak pernah disepakati',
      'No refund was ever promised in our agreement. The terms were clear before payment, and they did not include a refund for this situation.',
      'Tidak ada refund yang pernah dijanjikan dalam kesepakatan kami. Syaratnya jelas sebelum pembayaran, dan tidak termasuk refund untuk situasi ini.'),
    def('return-condition', 'counter-refund', 'Item not returned / returned damaged', 'Barang tidak dikembalikan / kembali rusak',
      'A refund was offered once the item came back, but it was never returned, or it came back damaged. The refund condition was not met.',
      'Refund ditawarkan setelah barang kembali, tapi barangnya tidak pernah dikembalikan, atau kembali dalam keadaan rusak. Syarat refund-nya tidak terpenuhi.'),
  ],
  service: [
    def('delivered-as-agreed', 'counter-service', 'Service delivered as agreed', 'Layanan diserahkan sesuai kesepakatan',
      'The service was delivered exactly within the agreed scope and deadline. Extra requests outside the scope were never part of the price.',
      'Layanan diserahkan persis dalam lingkup dan deadline yang disepakati. Permintaan ekstra di luar lingkup tidak pernah termasuk harga.'),
    def('client-changed-scope', 'counter-service', 'Client changed the scope', 'Klien mengubah lingkup',
      'The scope changed after we agreed, and the new requests caused the delay and the difference. The original agreement was kept on my side.',
      'Lingkupnya berubah setelah kami sepakat, dan permintaan baru itulah yang menyebabkan keterlambatan dan perbedaannya. Kesepakatan awal saya tepati.'),
    def('deadline-extended', 'counter-service', 'Deadline was extended together', 'Deadline diperpanjang bersama',
      'We agreed together to extend the deadline, so judging the delivery against the old date is not fair.',
      'Kami sepakat bersama memperpanjang deadline, jadi menilai penyerahan dari tanggal lama itu tidak adil.'),
  ],
  agreement: [
    def('kept-my-side', 'counter-agreement', 'I kept my side of the agreement', 'Saya menepati bagian saya',
      'I kept my side of the agreement in full and on time. The loss described did not come from anything I failed to do.',
      'Saya menepati bagian saya dari kesepakatan secara penuh dan tepat waktu. Kerugian yang diceritakan bukan berasal dari kegagalan saya.'),
    def('terms-were-clear', 'counter-agreement', 'The terms were clear', 'Syaratnya sudah jelas',
      'The terms were written clearly before we started, and this situation is covered by them. The claim asks for more than the agreement promised.',
      'Syaratnya tertulis jelas sebelum kami mulai, dan situasi ini tercakup di dalamnya. Klaim ini meminta lebih dari yang dijanjikan kesepakatan.'),
    def('other-side-first', 'counter-agreement', 'The other side broke it first', 'Pihak lain yang melanggar duluan',
      'The agreement broke down because the other side did not keep their part first. My side only reacted to that.',
      'Kesepakatan ini runtuh karena pihak lain tidak menepati bagiannya duluan. Pihak saya hanya bereaksi terhadap itu.'),
  ],
  game: [
    def('rule-applied-correctly', 'counter-game', 'Rule was applied correctly', 'Aturan diterapkan dengan benar',
      'The written rule covers exactly this situation and it was applied as written. The same rule applies to everyone.',
      'Aturan tertulis mencakup persis situasi ini dan diterapkan sebagaimana tertulis. Aturan yang sama berlaku untuk semua orang.'),
    def('same-treatment', 'counter-game', 'Same treatment as everyone', 'Perlakuan sama seperti semua orang',
      'Similar cases were treated the same way. There was no special treatment, favorable or otherwise.',
      'Kasus serupa diperlakukan dengan cara yang sama. Tidak ada perlakuan khusus, menguntungkan atau sebaliknya.'),
    def('warning-given', 'counter-game', 'Warning was given first', 'Peringatan sudah diberikan dulu',
      'A clear warning was given before any action was taken, and the behavior continued after it.',
      'Peringatan jelas sudah diberikan sebelum tindakan apa pun diambil, dan perilakunya berlanjut setelah itu.'),
  ],
  split: [
    def('already-paid-share', 'split-paid', 'I already paid my share', 'Saya sudah membayar bagian saya',
      'I already paid my full share of the shared cost. The difference claimed was settled at the time.',
      'Saya sudah membayar bagian penuh saya dari biaya bersama itu. Selisih yang diklaim sudah beres saat itu.'),
    def('split-agreed-differently', 'counter-split', 'Split was agreed differently', 'Pembagiannya disepakati beda',
      'We agreed a different split than the one claimed, based on who used or ordered what. My share under that agreement is already covered.',
      'Kami menyepakati pembagian yang beda dari yang diklaim, berdasarkan siapa memakai atau memesan apa. Bagian saya menurut kesepakatan itu sudah tertutup.'),
    def('amount-wrong', 'counter-split', 'Total amount is wrong', 'Total jumlahnya salah',
      'The total cost claimed does not match the receipt. Split fairly on the real total, my share is already paid.',
      'Total biaya yang diklaim tidak cocok dengan struknya. Dibagi adil dari total sebenarnya, bagian saya sudah terbayar.'),
  ],
  generic: [
    def('facts-different', 'counter-generic', 'The facts are different', 'Faktanya beda',
      'The facts are different from how the claim tells them. My evidence shows what actually happened.',
      'Faktanya beda dari yang diceritakan klaim itu. Bukti saya menunjukkan yang sebenarnya terjadi.'),
    def('terms-were-clear', 'counter-agreement', 'The terms were clear', 'Syaratnya sudah jelas',
      'The terms were written clearly before we started, and this situation is covered by them. The claim asks for more than the agreement promised.',
      'Syaratnya tertulis jelas sebelum kami mulai, dan situasi ini tercakup di dalamnya. Klaim ini meminta lebih dari yang dijanjikan kesepakatan.'),
    def('fair-split', 'counter-generic', 'A fair split', 'Bagi adil saja',
      'Both sides made mistakes here. A fair outcome is to split the difference rather than award everything to one side.',
      'Kedua pihak membuat kesalahan di sini. Hasil yang adil adalah membagi selisihnya, bukan memberikan semuanya ke satu pihak.'),
  ],
}

// Always offered after the kind-specific counters (except duplicates).
const ALWAYS: CounterDef[] = [
  def('fair-split', 'counter-generic', 'A fair split', 'Bagi adil saja',
    'Both sides made mistakes here. A fair outcome is to split the difference rather than award everything to one side.',
    'Kedua pihak membuat kesalahan di sini. Hasil yang adil adalah membagi selisihnya, bukan memberikan semuanya ke satu pihak.'),
]

export function counterTemplates(kind: ChallengeKind, lang: Lang): CounterTemplate[] {
  const seen = new Set<string>()
  const list = [...COUNTERS[kind], ...ALWAYS].filter(d => !seen.has(d.id) && seen.add(d.id))
  return [
    ...list.map(d => ({ id: d.id, label: d.label[lang], text: d.text[lang], evidenceSet: d.evidenceSet })),
    { id: 'other', label: OTHER.label[lang], text: '', evidenceSet: 'other' },
  ]
}

const opt = (id: string, enLabel: string, idLabel: string, enText: string, idText: string): [string, Localized] =>
  [id, { label: { en: enLabel, id: idLabel }, text: { en: enText, id: idText } }]

// Evidence description sections per counter evidence set. [date]/[amount]
// (and ID twins) auto-fill from the structured fields; other blanks stay
// for the user and are guarded before submit.
const EVIDENCE_SETS: Record<string, [string, Localized][]> = {
  'counter-item': [
    opt('listing-proof', 'Listing / description proof', 'Bukti listing / deskripsi',
      'Listing description as promised: [quote the listing]. Item sent on [date] matches it: [describe the match].',
      'Deskripsi listing yang dijanjikan: [kutip listingnya]. Barang dikirim pada [tanggal] sesuai deskripsi: [jelaskan kesesuaiannya].'),
    opt('delivery-proof', 'Delivery proof', 'Bukti pengiriman',
      'Delivery proof: [courier, tracking status, arrival date]. Condition when it left me: [describe].',
      'Bukti pengiriman: [kurir, status tracking, tanggal sampai]. Kondisi saat berangkat dari saya: [jelaskan].'),
    opt('buyer-messages', 'Buyer messages', 'Pesan pembeli',
      'Buyer messages: [dates and what the buyer actually said, or "no complaint until the case"].',
      'Pesan pembeli: [tanggal dan yang sebenarnya dikatakan pembeli, atau "tidak ada komplain sampai kasus ini"].'),
    opt('offer-made', 'Offer I made', 'Tawaran yang saya berikan',
      'Offer I made on [date]: [replacement, repair, or partial refund offered]. Their reply: [quote or "no reply"].',
      'Tawaran saya pada [tanggal]: [pengganti, perbaikan, atau refund sebagian yang ditawarkan]. Balasan mereka: [kutipan atau "tidak ada balasan"].'),
  ],
  'payment-sent': [
    opt('sent-proof', 'Payment sent proof', 'Bukti pembayaran terkirim',
      'Payment of [amount] sent on [date] to [wallet or account]. Reference: [hash or number].',
      'Pembayaran [jumlah] dikirim pada [tanggal] ke [wallet atau akun]. Referensi: [hash atau nomor].'),
    opt('agreed-amount', 'Agreed amount', 'Jumlah yang disepakati',
      'Agreed amount: [amount and where it was agreed]. Amount sent matches it in full.',
      'Jumlah yang disepakati: [jumlah dan di mana disepakati]. Jumlah terkirim sama persis, penuh.'),
    opt('recipient-confirmed', 'Recipient / status', 'Penerima / status',
      'Recipient: [wallet or account]. Status shown by explorer or bank: [describe].',
      'Penerima: [wallet atau akun]. Status yang ditunjukkan explorer atau bank: [jelaskan].'),
  ],
  'counter-work': [
    opt('agreed-scope', 'Agreed scope', 'Lingkup yang disepakati',
      'Agreed scope and price: [quote the agreement]. Deadline: [date].',
      'Lingkup dan harga yang disepakati: [kutip kesepakatannya]. Deadline: [tanggal].'),
    opt('what-arrived', 'What was actually delivered', 'Yang benar-benar diserahkan',
      'What was actually delivered: [describe the gaps against the agreed scope].',
      'Yang benar-benar diserahkan: [jelaskan kekurangannya dibanding lingkup yang disepakati].'),
    opt('messages', 'Messages about it', 'Pesan soal itu',
      'Messages: [dates and key lines about quality, scope, or price].',
      'Pesan: [tanggal dan baris kunci soal kualitas, lingkup, atau harga].'),
  ],
  'refund-sent': [
    opt('refund-proof', 'Refund sent proof', 'Bukti refund terkirim',
      'Refund of [amount] sent on [date] to [wallet or account]. Reference: [hash or number].',
      'Refund [jumlah] dikirim pada [tanggal] ke [wallet atau akun]. Referensi: [hash atau nomor].'),
    opt('refund-status', 'Refund status', 'Status refund',
      'Status shown by explorer or bank: [describe]. Nothing further is owed.',
      'Status yang ditunjukkan explorer atau bank: [jelaskan]. Tidak ada lagi yang terutang.'),
  ],
  'counter-refund': [
    opt('terms-quoted', 'Terms as written', 'Syarat sebagaimana tertulis',
      'Terms as written before payment: [quote the refund terms, or where they were shown].',
      'Syarat sebagaimana tertulis sebelum pembayaran: [kutip syarat refund-nya, atau di mana ditampilkan].'),
    opt('return-status', 'Return status', 'Status pengembalian barang',
      'Return status: [item returned or not, condition on arrival, dates].',
      'Status pengembalian: [barang dikembalikan atau tidak, kondisi saat sampai, tanggal].'),
    opt('messages', 'Messages about the refund', 'Pesan soal refund',
      'Messages: [dates and what was actually promised, or "no refund was promised"].',
      'Pesan: [tanggal dan yang sebenarnya dijanjikan, atau "tidak ada refund yang dijanjikan"].'),
  ],
  'counter-service': [
    opt('scope-delivered', 'Scope delivered', 'Lingkup yang diserahkan',
      'Agreed scope: [list]. Delivered on [date]: [what was handed over and where it can be seen].',
      'Lingkup yang disepakati: [daftar]. Diserahkan pada [tanggal]: [apa yang diserahkan dan di mana bisa dilihat].'),
    opt('scope-changes', 'Scope changes requested', 'Perubahan lingkup yang diminta',
      'Scope changes requested after agreement: [dates and what was added].',
      'Perubahan lingkup yang diminta setelah kesepakatan: [tanggal dan yang ditambahkan].'),
    opt('deadline-messages', 'Deadline messages', 'Pesan soal deadline',
      'Deadline messages: [dates and key lines about timing or extension].',
      'Pesan soal deadline: [tanggal dan baris kunci soal waktu atau perpanjangan].'),
  ],
  'counter-agreement': [
    opt('terms-quoted', 'The agreement as written', 'Kesepakatan sebagaimana tertulis',
      'The agreement as written: [quote the exact terms].',
      'Kesepakatan sebagaimana tertulis: [kutip syarat persisnya].'),
    opt('my-side-done', 'My side done', 'Bagian saya selesai',
      'My side done on [date]: [what I did, with proof].',
      'Bagian saya selesai pada [tanggal]: [apa yang saya lakukan, dengan buktinya].'),
    opt('their-side', 'Their side', 'Bagian mereka',
      'Their side: [what they owed, by when, and what actually happened].',
      'Bagian mereka: [apa kewajiban mereka, kapan, dan yang sebenarnya terjadi].'),
  ],
  'counter-game': [
    opt('rule-quoted', 'Written rule', 'Aturan tertulis',
      'Written rule: [quote the rule]. This case falls under it because: [explain briefly].',
      'Aturan tertulis: [kutip aturannya]. Kasus ini masuk aturan itu karena: [jelaskan singkat].'),
    opt('similar-cases', 'Similar cases', 'Kasus serupa',
      'Similar cases treated the same: [examples with dates].',
      'Kasus serupa diperlakukan sama: [contoh dengan tanggal].'),
    opt('warning-log', 'Warning / moderator log', 'Log peringatan / moderator',
      'Warnings and moderator actions: [dates and what was said].',
      'Peringatan dan tindakan moderator: [tanggal dan yang dikatakan].'),
  ],
  'split-paid': [
    opt('share-paid-proof', 'My share paid proof', 'Bukti bagian saya terbayar',
      'My share of [amount] paid on [date]. Reference: [hash or number].',
      'Bagian saya [jumlah] dibayar pada [tanggal]. Referensi: [hash atau nomor].'),
    opt('total-receipt', 'Total and receipt', 'Total dan struk',
      'Total cost: [amount]. Receipt date: [date]. My share under the agreed split: [amount].',
      'Total biaya: [jumlah]. Tanggal struk: [tanggal]. Bagian saya menurut pembagian yang disepakati: [jumlah].'),
  ],
  'counter-split': [
    opt('agreed-split', 'Agreed split', 'Pembagian yang disepakati',
      'Agreed split: [how it was divided and where that was agreed].',
      'Pembagian yang disepakati: [cara membaginya dan di mana disepakati].'),
    opt('receipt-total', 'Receipt total', 'Total struk',
      'Receipt total: [amount] on [date]. What I already covered: [amount].',
      'Total struk: [jumlah] pada [tanggal]. Yang sudah saya talangi: [jumlah].'),
    opt('messages', 'Messages about the split', 'Pesan soal pembagian',
      'Messages: [dates and key lines about who pays what].',
      'Pesan: [tanggal dan baris kunci soal siapa membayar apa].'),
  ],
  'counter-generic': [
    opt('what-happened', 'What actually happened', 'Yang sebenarnya terjadi',
      'What actually happened: [describe with dates].',
      'Yang sebenarnya terjadi: [jelaskan dengan tanggal].'),
    opt('proof', 'Proof', 'Bukti',
      'Proof: [chat quotes, receipts, or witnesses that support my side].',
      'Bukti: [kutipan chat, struk, atau saksi yang mendukung pihak saya].'),
    opt('fair-outcome', 'Fair outcome', 'Hasil yang adil',
      'Fair outcome I propose: [split or settlement and why it is fair].',
      'Hasil adil yang saya usulkan: [pembagian atau penyelesaian dan kenapa adil].'),
  ],
  other: [],
}

export function counterDescriptionOptions(evidenceSet: string, lang: Lang): CounterDescriptionOption[] {
  const set = EVIDENCE_SETS[evidenceSet] || EVIDENCE_SETS['counter-generic']
  return [
    ...set.map(([id, o]) => ({ id, label: o.label[lang], text: o.text[lang] })),
    { id: 'other', label: OTHER.label[lang], text: '' },
  ]
}
