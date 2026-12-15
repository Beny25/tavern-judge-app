# Tavern Judge App

Pin your case to the notice board. Pick a template, fill the blanks, and let
GenLayer validators judge it.

Live app: https://tavern-judge-app.vercel.app
Demo video: https://youtu.be/SSu15cYVoaE
StudioNet testnet only. Test GEN has no real monetary value.

## What this is

This is the Projects edition of Tavern Judge. The Intelligent Contract itself
was submitted separately from
[Beny25/tavern-judge](https://github.com/Beny25/tavern-judge), and this app
talks to that same deployed contract:

- Contract (v3, StudioNet, chain 61999):
  [`0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9`](https://explorer-studio.genlayer.com/address/0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9)
- Source: [`contracts/tavern_judge.py`](contracts/tavern_judge.py)

Same contract, new front door. The interface here is a daylight notice board
instead of the midnight tavern, and the case form starts from templates so
people do not stare at an empty box.

## Templates first

Opening a case starts with three dropdowns:

- Dispute category: payment, delivery, service, broken agreement,
  game or community, shared cost, or Other
- Claim template: owed money, refund, fair split, rule on my side, or Other
- Evidence template: chat agreement, receipt, timeline, witnesses, or Other

Picking one fills the title, claim, and evidence fields. Everything stays
editable before you send it, and Other always leaves the writing to you.

The evidence choices follow the case you picked. An item that arrived
different from the listing offers item condition, the promised
specification, delivery details, and seller communication. A refund case
offers the refund agreement, the amount, the request date, and the seller's
response. Payment, service, agreement, game, and shared-cost cases each
have their own set, and Other is always there if none of them fit.
Changing the category or template clears the old description, so text from
a previous case never rides along into the next one.

Amount and date are proper fields, not blanks to hunt for in a paragraph.
The date starts on today, since that is when most cases get opened, and
you can change it if the incident happened earlier. A transaction
reference is optional. What you type in those fields lands in the evidence
text as you type.

Templates come with blanks like `[date]` and `[quote the key lines]`. A
guard watches for them. While any bracket is still unfilled, the send
button stays off and the message names the exact blanks left. Template
placeholders never go on-chain as evidence.

Party B gets the same help. When someone opens the accept form, the app
reads the challenge and offers counter-claims that fit it. For an item
dispute that means the item matched the description, the buyer changed
their mind, a replacement was already offered, or a fair split. The
evidence dropdown follows the counter-claim picked, with the same amount,
date, and placeholder guard, plus Other for writing it your own way.

Claims and evidence can be in any language, and the two sides do not need
to match. Case #5 settled on 15 December 2026 with Party A claiming in
English and Party B answering in Indonesian. The judge's reasoning
referred to Party B's Indonesian evidence correctly, noting that the
tracking proved delivery but not that the item matched its specification,
and ruled for A with 68% confidence.

## Make it yours

Three small controls sit in the header, next to the faucet button:

- Language: the whole interface switches between Indonesian and English,
  templates included. Your choice is remembered, and a first visit follows
  your browser language.
- Theme: a daylight notice board by day, a dark gold tavern at night. The
  first visit follows your system setting, after that it remembers yours.
- Music: a quiet tavern loop of plucked lute, a low warm drone, a soft
  fireplace, and an occasional gentle chime. It is synthesized in your
  browser, so there is no audio file to load. It starts off, because nobody
  likes a surprise soundtrack. Turn it on once and it comes back on your
  next visit after your first tap, and it pauses when the tab is hidden.

## Three modes

| Mode | Stake | Opponent | Payout |
|---|---|---|---|
| Casual dispute | none, free practice | named wallet or public table | none, the verdict is the prize |
| Public challenge | symmetric GEN | first wallet to match the stake | winner takes both stakes |
| Direct challenge | symmetric GEN | one named wallet | winner takes both stakes |

Both sides always stake exactly the same amount. There is no platform fee
and no admin who can touch the escrow, not even the deployer. If nobody
accepts before the deadline, Party A reclaims the stake. A SPLIT verdict
refunds each side.

## How a case runs

1. Connect a wallet. Mobile browsers work through WalletConnect. The faucet
   button at the top gives 10 test GEN.
2. Open a case from a template, or write your own.
3. Party B accepts with the exact same stake and answers.
4. Anyone calls settle. Validators each run the judge prompt on their own
   and have to agree on A, B, or SPLIT.
5. Payouts finalize after the decision. "Dispatched" means the transfer
   was emitted; it lands after finalization.

## Honest limits

This is testnet software, not a court and not legal arbitration. Claims and
evidence are public on-chain text, so never put private data in them. The
judge treats evidence as untrusted data, which makes prompt injection hard,
never proven impossible.

## Run it locally

```bash
cd app
npm install
npm run dev
```

Built with Vite, React, TypeScript, and genlayer-js.
