// The savings ledger: the one rule of Flicktail lives here.
//
//   house money = what your savings are worth now − what you put in
//
// Cards may only spend house money. With the advance switched on, a card may also spend
// up to `advanceWeeks` of future interest now; that is your own savings spent early, and the
// interest earns it back over time. Everything is in US dollars (USDC).

export type CardRecord = {
  week: string
  mint: string
  symbol: string
  image?: string | null
  decimals: number
  spentUsd: number
  fromAdvanceUsd: number
  tokenAmount: number
  // Raw token units the swap was quoted to deliver (exact, unlike tokenAmount).
  tokenRaw?: string
  signature: string
  at: number
  soldAt?: number
}

// A prediction bet. House money leaves savings as USDC (state 'swapped'), then the order is
// placed ('placed'). If the order never happens, the USDC can go back ('returned').
export type BetRecord = {
  week: string
  marketId: string
  isYes: boolean
  label: string
  eventTitle: string
  stakeUsd: number // what the order deposits
  spentUsd: number // what left savings for it
  fromAdvanceUsd: number
  usdcRaw: string // USDC the swap delivered
  swapSignature: string
  orderSignature?: string // set as soon as the wallet returns it
  orderPubkey?: string // set before the wallet is asked, so a landed order is never lost
  positionPubkey?: string
  orderAt?: number // when the wallet was asked to sign the order
  returnSignature?: string // the swap putting the stake back into savings, once sent
  returnAt?: number
  at: number
  state: 'swapped' | 'placed' | 'returned'
}

// Bet payouts or sale proceeds sitting in the wallet, not yet saved.
export type Unsaved = { mint: string; raw: string; usd: number }

export type SaleRecord = {
  mint: string
  symbol: string
  proceedsUsd: number
  into: 'savings' | 'usdc'
  signature: string
  at: number
}

export type Ledger = {
  version: 1
  principalUsd: number
  advanceOn: boolean
  lockedInUsd: number
  cards: CardRecord[]
  sales?: SaleRecord[]
  bets?: BetRecord[]
  unsaved?: Unsaved[]
  createdAt: number
  // When the app last changed the ledger after one of its own transactions.
  updatedAt?: number
}

export const DEFAULT_ADVANCE_WEEKS = 26
const DUST = 0.000001
// Balances read this soon after the app's own transaction may still show the old amounts.
export const SETTLE_MS = 90_000

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

// A wallet seen for the first time: everything already in savings counts as protected.
export function newLedger(savingsUsd: number, now = Date.now()): Ledger {
  return { version: 1, principalUsd: round6(Math.max(0, savingsUsd)), advanceOn: false, lockedInUsd: 0, cards: [], createdAt: now }
}

export function earnedUsd(savingsUsd: number, l: Ledger): number {
  return savingsUsd - l.principalUsd
}

export function weeklyInterestUsd(principalUsd: number, apyPct: number): number {
  return (Math.max(0, principalUsd) * Math.max(0, apyPct)) / 100 / 52
}

export function advanceCapUsd(l: Ledger, apyPct: number, weeks = DEFAULT_ADVANCE_WEEKS): number {
  return l.advanceOn ? weeklyInterestUsd(l.principalUsd, apyPct) * weeks : 0
}

// What a card may spend right now.
export function spendableUsd(savingsUsd: number, l: Ledger, apyPct: number, weeks = DEFAULT_ADVANCE_WEEKS): number {
  const room = earnedUsd(savingsUsd, l) + advanceCapUsd(l, apyPct, weeks)
  return Math.max(0, Math.min(savingsUsd, room))
}

// How far savings sit below what you put in (only possible after using the advance).
export function shortfallUsd(savingsUsd: number, l: Ledger): number {
  return Math.max(0, l.principalUsd - savingsUsd)
}

export function daysToRepay(savingsUsd: number, l: Ledger, apyPct: number): number {
  const s = shortfallUsd(savingsUsd, l)
  if (s <= DUST) return 0
  const perDay = (l.principalUsd * apyPct) / 100 / 365
  return perDay > 0 ? s / perDay : Infinity
}

export function afterDeposit(l: Ledger, addedUsd: number): Ledger {
  return { ...l, principalUsd: round6(l.principalUsd + Math.max(0, addedUsd)) }
}

// Withdrawing takes from protected savings; house money stays for cards.
// An outstanding advance shortfall stays a shortfall: a withdrawal never resets it.
export function afterWithdraw(l: Ledger, withdrawnUsd: number, savingsAfterUsd: number): Ledger {
  const principal = Math.max(0, l.principalUsd - withdrawnUsd)
  return { ...l, principalUsd: round6(savingsAfterUsd <= DUST ? 0 : principal) }
}

// Undo part of a deposit that was recorded early but did not land.
export function withPrincipalDelta(l: Ledger, deltaUsd: number): Ledger {
  return { ...l, principalUsd: round6(Math.max(0, l.principalUsd + deltaUsd)) }
}

export function advancedUsd(l: Ledger): number {
  const cards = l.cards.reduce((s, c) => s + (c.fromAdvanceUsd || 0), 0)
  const bets = (l.bets ?? []).filter((b) => b.state !== 'returned').reduce((s, b) => s + (b.fromAdvanceUsd || 0), 0)
  return cards + bets
}

export function afterBetSwap(l: Ledger, bet: BetRecord): Ledger {
  return { ...l, bets: [...(l.bets ?? []), bet] }
}

// The order is built: remember which order and position it is before asking the wallet.
export function afterBetOrdering(l: Ledger, swapSignature: string, o: Pick<BetRecord, 'orderPubkey' | 'positionPubkey' | 'orderAt'>): Ledger {
  return { ...l, bets: (l.bets ?? []).map((b) => (b.swapSignature === swapSignature ? { ...b, ...o } : b)) }
}

// The swap that puts these bets' stake back into savings has been sent (not yet confirmed).
export function afterBetsReturning(l: Ledger, swapSignatures: string[], returnSignature: string): Ledger {
  const back = new Set(swapSignatures)
  return {
    ...l,
    bets: (l.bets ?? []).map((b) => (back.has(b.swapSignature) ? { ...b, returnSignature, returnAt: Date.now() } : b)),
  }
}

export function afterBetSigned(l: Ledger, swapSignature: string, orderSignature: string): Ledger {
  return { ...l, bets: (l.bets ?? []).map((b) => (b.swapSignature === swapSignature ? { ...b, orderSignature } : b)) }
}

export function afterBetPlaced(l: Ledger, swapSignature: string, placed: Pick<BetRecord, 'orderSignature' | 'orderPubkey' | 'positionPubkey'>): Ledger {
  return { ...l, bets: (l.bets ?? []).map((b) => (b.swapSignature === swapSignature ? { ...b, ...placed, state: 'placed' as const } : b)) }
}

// USDC that left savings for bets that were never placed.
export function strandedRaw(l: Ledger): bigint {
  return (l.bets ?? []).filter((b) => b.state === 'swapped').reduce((s, b) => s + BigInt(b.usdcRaw || '0'), BigInt(0))
}

export function strandedUsd(l: Ledger): number {
  return (l.bets ?? []).filter((b) => b.state === 'swapped').reduce((s, b) => s + b.stakeUsd, 0)
}

// The stranded USDC of these bets went back into savings: savings rise again, so house money
// (and any advance they used) is restored. Only bets whose order surely never landed.
export function afterBetsReturned(l: Ledger, swapSignatures: string[]): Ledger {
  const back = new Set(swapSignatures)
  return {
    ...l,
    bets: (l.bets ?? []).map((b) => (b.state === 'swapped' && back.has(b.swapSignature) ? { ...b, state: 'returned' as const } : b)),
  }
}

// Money moved from the wallet into savings that is not a bet's own stake (payouts, refunds,
// JupUSD): it becomes protected savings, and any tracked winnings of that mint are used up first.
export function afterWalletSaved(l: Ledger, mint: string, raw: bigint, proceedsUsd: number): Ledger {
  const unsaved = (l.unsaved ?? [])
    .map((u) => {
      if (u.mint !== mint) return u
      const left = BigInt(u.raw) - raw
      return left > BigInt(0) ? { ...u, raw: left.toString(), usd: Number(left) / 1e6 } : null
    })
    .filter((u): u is Unsaved => u !== null)
  return afterLockIn({ ...l, unsaved }, proceedsUsd)
}

export function afterWinnings(l: Ledger, items: Unsaved[]): Ledger {
  const next = [...(l.unsaved ?? [])]
  for (const it of items) {
    if (BigInt(it.raw) <= BigInt(0)) continue
    const i = next.findIndex((u) => u.mint === it.mint)
    if (i >= 0) next[i] = { mint: it.mint, raw: (BigInt(next[i].raw) + BigInt(it.raw)).toString(), usd: next[i].usd + it.usd }
    else next.push(it)
  }
  return { ...l, unsaved: next }
}

export function unsavedUsd(l: Ledger): number {
  return (l.unsaved ?? []).reduce((s, u) => s + u.usd, 0)
}

// Winnings saved for one mint: they become protected savings.
export function afterWinningsSaved(l: Ledger, mint: string, proceedsUsd: number): Ledger {
  return afterLockIn({ ...l, unsaved: (l.unsaved ?? []).filter((u) => u.mint !== mint) }, proceedsUsd)
}

export function afterCard(l: Ledger, card: CardRecord): Ledger {
  return { ...l, cards: [...l.cards, card] }
}

// Selling a card's token back into savings makes the proceeds protected.
export function afterLockIn(l: Ledger, proceedsUsd: number): Ledger {
  return {
    ...l,
    principalUsd: round6(l.principalUsd + Math.max(0, proceedsUsd)),
    lockedInUsd: round6(l.lockedInUsd + Math.max(0, proceedsUsd)),
  }
}

export function withAdvance(l: Ledger, on: boolean): Ledger {
  return { ...l, advanceOn: on }
}

// Keep the ledger honest when savings change outside the app. `snapshotAt` is when the
// balance was read; a reading taken soon after the app's own change is ignored, because it
// can predate that change (otherwise a fresh deposit could be mistaken for house money).
export function reconcile(l: Ledger, savingsUsd: number, snapshotAt?: number): Ledger {
  if (snapshotAt !== undefined && snapshotAt < (l.updatedAt ?? 0) + SETTLE_MS) return l
  if (savingsUsd <= DUST && l.principalUsd > 0) return { ...l, principalUsd: 0 }
  // Savings below what you put in by more than the advance ever spent means money left
  // outside the app: follow it down, keeping at most the advance as a shortfall.
  const advanced = advancedUsd(l)
  if (savingsUsd < l.principalUsd - advanced - 0.01) {
    return { ...l, principalUsd: round6(savingsUsd + advanced) }
  }
  return l
}

// How much of a purchase came from the advance rather than earned interest.
export function fromAdvanceUsd(spendUsd: number, savingsUsd: number, l: Ledger): number {
  return Math.max(0, spendUsd - Math.max(0, earnedUsd(savingsUsd, l)))
}

// Selling a card's token: the cards for that token are closed, and proceeds sold into
// savings become protected.
export function afterSale(l: Ledger, sale: SaleRecord): Ledger {
  const cards = l.cards.map((c) => (c.mint === sale.mint && !c.soldAt ? { ...c, soldAt: sale.at } : c))
  const next = { ...l, cards, sales: [...(l.sales ?? []), sale] }
  return sale.into === 'savings' ? afterLockIn(next, sale.proceedsUsd) : next
}

export function openCards(l: Ledger, mint?: string): CardRecord[] {
  return l.cards.filter((c) => !c.soldAt && (mint === undefined || c.mint === mint))
}

// Raw units of a token that the app's open cards bought. Only this much is ever sold, so
// tokens the wallet held before are never touched.
export function heldRaw(l: Ledger, mint: string): bigint {
  return openCards(l, mint).reduce((sum, c) => {
    const raw = c.tokenRaw ?? Math.floor(c.tokenAmount * 10 ** c.decimals).toString()
    return sum + BigInt(raw)
  }, BigInt(0))
}

export function minRaw(a: bigint, b: bigint): bigint {
  return a < b ? a : b
}

export function cardsSpentUsd(l: Ledger): number {
  return l.cards.reduce((s, c) => s + c.spentUsd, 0)
}

// ISO week id like "2026-W51" (weeks start on Monday, UTC).
export function isoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export function cardsThisWeek(l: Ledger, week: string): CardRecord[] {
  return l.cards.filter((c) => c.week === week)
}
