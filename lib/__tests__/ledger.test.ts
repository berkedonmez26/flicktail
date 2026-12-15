// Run with: npm test   (Node's built-in test runner, no extra packages)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advanceCapUsd,
  afterCard,
  afterDeposit,
  afterLockIn,
  afterSale,
  afterBetSwap,
  afterBetPlaced,
  afterBetsReturned,
  afterBetOrdering,
  afterBetSigned,
  afterWalletSaved,
  afterWinnings,
  afterWinningsSaved,
  strandedRaw,
  strandedUsd,
  unsavedUsd,
  advancedUsd,
  afterWithdraw,
  daysToRepay,
  earnedUsd,
  fromAdvanceUsd,
  heldRaw,
  isoWeek,
  minRaw,
  newLedger,
  openCards,
  SETTLE_MS,
  reconcile,
  shortfallUsd,
  spendableUsd,
  weeklyInterestUsd,
  withAdvance,
} from '../ledger.ts'
import { cardMessage, pickThree, seedFromBytes } from '../card-pick.ts'

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`)

test('a new wallet treats everything already saved as protected', () => {
  const l = newLedger(250)
  close(l.principalUsd, 250)
  close(earnedUsd(250, l), 0)
  close(spendableUsd(250, l, 3.1), 0)
})

test('only interest is spendable without the advance', () => {
  const l = afterDeposit(newLedger(0), 1000)
  close(spendableUsd(1000.59, l, 3.1), 0.59, 1e-6)
  close(spendableUsd(999, l, 3.1), 0)
})

test('the advance allows up to 26 weeks of interest, never more than savings', () => {
  const l = withAdvance(afterDeposit(newLedger(0), 1000), true)
  const cap = advanceCapUsd(l, 3.1)
  close(cap, weeklyInterestUsd(1000, 3.1) * 26)
  close(cap, 15.5)
  close(spendableUsd(1000, l, 3.1), 15.5)
  const tiny = withAdvance(afterDeposit(newLedger(0), 1), true)
  assert.ok(spendableUsd(0.001, tiny, 3.1) <= 0.001)
})

test('a card bought with the advance creates a shortfall that interest repays', () => {
  const l = withAdvance(afterDeposit(newLedger(0), 1000), true)
  const savingsAfter = 1000 - 10
  close(fromAdvanceUsd(10, 1000, l), 10)
  close(shortfallUsd(savingsAfter, l), 10)
  const days = daysToRepay(savingsAfter, l, 3.1)
  close(days, 10 / ((1000 * 3.1) / 100 / 365), 1e-6)
  close(spendableUsd(savingsAfter, l, 3.1), 5.5, 1e-9)
})

test('withdrawing reduces protected savings and clears it when empty', () => {
  const l = afterDeposit(newLedger(0), 100)
  close(afterWithdraw(l, 40, 60.5).principalUsd, 60)
  close(afterWithdraw(l, 100.5, 0).principalUsd, 0)
})

test('locking a winner into savings protects the proceeds', () => {
  const l = afterLockIn(afterDeposit(newLedger(0), 100), 7)
  close(l.principalUsd, 107)
  close(l.lockedInUsd, 7)
  close(earnedUsd(107, l), 0)
})

test('reconcile follows withdrawals made outside the app, but keeps advance shortfalls', () => {
  const l = afterDeposit(newLedger(0), 100)
  close(reconcile(l, 50).principalUsd, 50)
  const spent = (fromAdvanceUsd: number) => ({ week: 'w', mint: 'm', symbol: 'X', decimals: 6, spentUsd: 5, fromAdvanceUsd, tokenAmount: 1, signature: 's', at: 0 })
  const adv = afterCard(withAdvance(l, true), spent(5))
  close(reconcile(adv, 95).principalUsd, 100)
  // An outside withdrawal on top of an advance shortfall: follow it, keep the $5 shortfall.
  close(reconcile(adv, 45).principalUsd, 50)
  // A card paid only from interest never blocks following a withdrawal.
  close(reconcile(afterCard(l, spent(0)), 50).principalUsd, 50)
  close(reconcile(l, 0).principalUsd, 0)
})

test('a withdrawal never erases an advance shortfall', () => {
  const l = afterCard(withAdvance(afterDeposit(newLedger(0), 1000), true), { week: 'w', mint: 'm', symbol: 'X', decimals: 6, spentUsd: 15.5, fromAdvanceUsd: 15.5, tokenAmount: 1, signature: 's', at: 0 })
  const after = afterWithdraw(l, 1, 983.5)
  close(after.principalUsd, 999)
  close(shortfallUsd(983.5, after), 15.5)
  close(spendableUsd(983.5, after, 3.1), 0)
})

test('a balance read right after a deposit never turns the deposit into house money', () => {
  const t = 1_000_000
  const first = { ...afterDeposit(newLedger(0), 5), updatedAt: t }
  // The balance service still shows the old (empty) savings 2 seconds later.
  const stale = reconcile(first, 0, t + 2_000)
  close(stale.principalUsd, 5)
  close(earnedUsd(5, stale), 0)
  // A reading well after the change is trusted again.
  close(reconcile(first, 0, t + SETTLE_MS + 1).principalUsd, 0)
  // Old ledgers without updatedAt and callers without a timestamp behave as before.
  close(reconcile(afterDeposit(newLedger(0), 100), 50).principalUsd, 50)
})

const card = (mint: string, raw: string, extra = {}) => ({
  week: '2026-W51',
  mint,
  symbol: mint.toUpperCase(),
  decimals: 5,
  spentUsd: 0.5,
  fromAdvanceUsd: 0.5,
  tokenAmount: Number(raw) / 1e5,
  tokenRaw: raw,
  signature: 'sig',
  at: 1,
  ...extra,
})

test('only tokens the cards bought are ever sold, never what the wallet held before', () => {
  let l = afterCard(afterCard(afterCard(newLedger(100), card('bonk', '2783000000')), card('bonk', '1000')), card('wif', '50'))
  assert.equal(heldRaw(l, 'bonk'), BigInt('2783001000'))
  // The wallet holds far more BONK than the cards bought: sell only the cards' amount.
  assert.equal(minRaw(BigInt('900000000000'), heldRaw(l, 'bonk')), BigInt('2783001000'))
  // The swap delivered slightly less than quoted: sell what is there.
  assert.equal(minRaw(BigInt('2782990000'), heldRaw(l, 'bonk')), BigInt('2782990000'))
  l = afterSale(l, { mint: 'bonk', symbol: 'BONK', proceedsUsd: 1.2, into: 'savings', signature: 's2', at: 5 })
  assert.equal(heldRaw(l, 'bonk'), BigInt(0))
  assert.equal(openCards(l).length, 1)
  close(l.principalUsd, 101.2)
  close(l.lockedInUsd, 1.2)
  assert.equal(l.sales?.length, 1)
  const toUsdc = afterSale(l, { mint: 'wif', symbol: 'WIF', proceedsUsd: 0.4, into: 'usdc', signature: 's3', at: 6 })
  close(toUsdc.principalUsd, 101.2)
  assert.equal(openCards(toUsdc).length, 0)
  // Cards recorded before tokenRaw existed fall back to tokenAmount.
  const legacy = afterCard(newLedger(0), { ...card('old', '0'), tokenRaw: undefined, tokenAmount: 12.5 })
  assert.equal(heldRaw(legacy, 'old'), BigInt(1250000))
})

test('prediction bets: stranded USDC, returns, winnings and the advance', () => {
  const bet = { week: 'w', marketId: 'POLY-1', isYes: true, label: 'Yes', eventTitle: 'E', stakeUsd: 5, spentUsd: 5.01, fromAdvanceUsd: 4, usdcRaw: '5012000', swapSignature: 's1', at: 0, state: 'swapped' as const }
  let l = afterBetSwap(withAdvance(afterDeposit(newLedger(0), 400), true), bet)
  assert.equal(strandedRaw(l), BigInt(5012000))
  close(strandedUsd(l), 5)
  close(advancedUsd(l), 4)
  const returned = afterBetsReturned(l, ['s1'])
  assert.equal(strandedRaw(returned), BigInt(0))
  close(advancedUsd(returned), 0)
  // returning other bets leaves this one alone
  assert.equal(strandedRaw(afterBetsReturned(l, ['other'])), BigInt(5012000))
  // the order identity is kept before signing, and the signature as soon as it exists
  const ordering = afterBetSigned(afterBetOrdering(l, 's1', { orderPubkey: 'op', positionPubkey: 'pp', orderAt: 1 }), 's1', 'o1')
  assert.equal(ordering.bets?.[0].positionPubkey, 'pp')
  assert.equal(ordering.bets?.[0].orderSignature, 'o1')
  assert.equal(ordering.bets?.[0].state, 'swapped')
  l = afterBetPlaced(l, 's1', { orderSignature: 'o1', orderPubkey: 'op', positionPubkey: 'pp' })
  assert.equal(strandedRaw(l), BigInt(0))
  close(advancedUsd(l), 4)
  l = afterWinnings(l, [{ mint: 'U', raw: '9000000', usd: 9 }])
  l = afterWinnings(l, [{ mint: 'U', raw: '1000000', usd: 1 }, { mint: 'J', raw: '0', usd: 0 }])
  close(unsavedUsd(l), 10)
  assert.equal(l.unsaved?.length, 1)
  l = afterWinningsSaved(l, 'U', 9.98)
  close(unsavedUsd(l), 0)
  close(l.principalUsd, 409.98)
  // saving from the wallet uses up tracked winnings of that mint and raises principal
  l = afterWalletSaved(afterWinnings(l, [{ mint: 'J', raw: '3000000', usd: 3 }]), 'J', BigInt(2000000), 1.99)
  close(unsavedUsd(l), 1)
  close(l.principalUsd, 411.97)
  l = afterWalletSaved(l, 'J', BigInt(5000000), 4.98)
  close(unsavedUsd(l), 0)
})

test('cards are recorded', () => {
  const l = afterCard(newLedger(0), {
    week: '2026-W51',
    mint: 'm',
    symbol: 'X',
    decimals: 6,
    spentUsd: 1,
    fromAdvanceUsd: 0,
    tokenAmount: 10,
    signature: 's',
    at: 0,
  })
  assert.equal(l.cards.length, 1)
})

test('ISO weeks', () => {
  assert.equal(isoWeek(new Date(Date.UTC(2026, 11, 15))), '2026-W51')
  assert.equal(isoWeek(new Date(Date.UTC(2026, 0, 1))), '2026-W01')
  assert.equal(isoWeek(new Date(Date.UTC(2027, 0, 1))), '2026-W53')
})

test('card pick is deterministic per seed and differs across rounds', () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ mint: `mint${i}` }))
  const seed = seedFromBytes(new TextEncoder().encode('signature bytes'))
  const a = pickThree(items, seed).map((x) => x.mint)
  const b = pickThree([...items].reverse(), seed).map((x) => x.mint)
  assert.deepEqual(a, b)
  assert.equal(new Set(a).size, 3)
  const r1 = pickThree(items, seed, 1).map((x) => x.mint)
  assert.notDeepEqual(a, r1)
  assert.equal(pickThree(items.slice(0, 2), seed).length, 2)
  assert.match(cardMessage('Addr', '2026-W51'), /moves no funds/)
})
