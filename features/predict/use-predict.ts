// Prediction-market bets for useHouse: only house money (and the advance) is ever bet, and
// every step is recorded in the ledger before the wallet is asked, so nothing is lost if the
// app closes or a step fails.
import { useQuery } from '@tanstack/react-query'
import type { VersionedTransaction } from '@solana/web3.js'
import type { MutableRefObject } from 'react'
import { useCallback, useMemo } from 'react'
import { rpcUrl } from '@/lib/api'
import { signatureStatus } from '@/lib/confirm'
import { Balances, getBalances, getQuote, Quote, SAVINGS_MINT, USDC_MINT } from '@/lib/jupiter'
import {
  afterBetOrdering,
  afterBetPlaced,
  afterBetsReturned,
  afterBetsReturning,
  afterBetSigned,
  afterBetSwap,
  afterWalletSaved,
  afterWinnings,
  afterWinningsSaved,
  BetRecord,
  fromAdvanceUsd,
  isoWeek,
  Ledger,
  minRaw,
  strandedUsd as strandedUsdOf,
  Unsaved,
  unsavedUsd as unsavedUsdOf,
} from '@/lib/ledger'
import {
  buildClaim,
  buildOrder,
  buildSell,
  getMarket,
  getPositions,
  getPredictList,
  JUPUSD_MINT,
  orderStatus,
  PREDICT_MIN_USD,
  txFrom,
} from '@/lib/predict'
import type { OrderStatus, Predict, PredictPosition } from './types'

type Landing = 'confirmed' | 'failed' | 'timeout'

export type PredictDeps = {
  owner: string | null
  readOnly: boolean
  balances: Balances | undefined
  ledger: Ledger | null
  ledgerRef: MutableRefObject<Ledger | null>
  spendableUsd: number
  savingsUsd: number
  assetsPerShare: number
  exclusive: <T>(fn: () => Promise<T>) => Promise<T>
  signAndSend: (tx: VersionedTransaction) => Promise<string>
  sendQuote: (q: Quote) => Promise<{ quote: Quote; signature: string }>
  send: (inputMint: string, outputMint: string, amount: string) => Promise<{ quote: Quote; signature: string }>
  confirm: (signature: string) => Promise<Landing>
  freshBalances: (mint: string, before: string | undefined) => Promise<{ fresh?: Balances; moved: boolean }>
  commit: (update: (l: Ledger) => Ledger, fresh?: Balances) => Promise<void>
  refresh: () => Promise<void>
  notConfirmed: (signature: string) => Error
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const PAYOUT_MINTS = [USDC_MINT, JUPUSD_MINT]
// A Solana transaction can only land within about 90 s of being signed (blockhash expiry).
const LAND_WINDOW_MS = 180_000
const cents = (p: number) => `${Math.round(p * 100)}¢`

export function usePredict(d: PredictDeps): Predict {
  const { owner } = d
  const list = useQuery({ queryKey: ['predict-list'], queryFn: getPredictList, staleTime: 60_000, refetchInterval: 90_000 })
  const allPositions = useQuery({
    queryKey: ['predict-positions', owner],
    queryFn: () => getPositions(owner as string),
    enabled: !!owner,
    refetchInterval: 30_000,
  })

  // Only positions Flicktail opened (by position account, known before the wallet signs).
  // A position account is per wallet, market and side, so contracts bought elsewhere on the
  // same side show up too.
  const bets = d.ledger?.bets ?? []
  const positionsData = useMemo(() => {
    if (!allPositions.data) return undefined
    const mine = new Set(bets.filter((b) => b.positionPubkey).map((b) => b.positionPubkey as string))
    const sides = new Set(bets.filter((b) => b.state === 'placed').map((b) => `${b.marketId}:${b.isYes}`))
    return allPositions.data.filter((p) => mine.has(p.pubkey) || sides.has(`${p.marketId}:${p.isYes}`))
  }, [allPositions.data, bets])

  // Betting pauses only when there are no fresh odds. Jupiter itself refuses orders from the
  // countries it does not serve; the bet panel asks the user to confirm bets are legal for them.
  let blockedReason: string | null = null
  if (list.error && !list.data) blockedReason = 'Could not load the markets. Try again in a minute.'
  else if (!list.data) blockedReason = 'Loading the markets…'
  else if (list.data.stale) blockedReason = 'The odds are out of date right now. Try again in a few minutes.'
  const allowed = blockedReason === null

  const snapshot = useCallback(async (): Promise<Balances | undefined> => {
    try {
      return await getBalances(owner as string)
    } catch {
      return undefined
    }
  }, [owner])

  // Wait until a payout or sale shows up as USDC or JupUSD, and return what arrived.
  const arrivals = useCallback(
    async (before: Balances | undefined, tries = 10): Promise<{ fresh?: Balances; items: Unsaved[] }> => {
      let latest: Balances | undefined
      for (let i = 0; i < tries; i++) {
        try {
          latest = await getBalances(owner as string)
          const items = PAYOUT_MINTS.map((mint) => {
            const delta = BigInt(latest?.[mint]?.amount ?? '0') - BigInt(before?.[mint]?.amount ?? '0')
            return { mint, raw: delta.toString(), usd: Number(delta) / 1e6 }
          }).filter((x) => BigInt(x.raw) > BigInt(0))
          if (items.length) return { fresh: latest, items }
        } catch {
          // keep trying
        }
        await sleep(1500)
      }
      return { fresh: latest, items: [] }
    },
    [owner],
  )

  const placeBet = useCallback<Predict['placeBet']>(
    (option, event, usd, onStage) =>
      d.exclusive(async () => {
        if (!owner) throw new Error('Connect a wallet first')
        if (d.readOnly) throw new Error('Preview mode is read-only. Connect your own wallet to bet.')
        if (!allowed) throw new Error(blockedReason ?? 'Betting is paused right now.')
        if (!d.ledgerRef.current) throw new Error('Still loading your savings')
        if (!(usd >= PREDICT_MIN_USD)) throw new Error(`The minimum bet is $${PREDICT_MIN_USD}.`)
        if (list.data && !list.data.tradingActive) throw new Error('Jupiter has paused prediction trading. Try again later.')
        if ((d.balances?.SOL?.uiAmount ?? 0) < 0.01) throw new Error('You need about 0.01 SOL in the wallet for fees and the bet accounts.')
        const stakeMicro = Math.round(usd * 1e6)

        // The price on screen can be up to 90 s old: check the market right now.
        const market = await getMarket(option.marketId)
        if (!market.open) {
          void list.refetch()
          throw new Error('This market is no longer open.')
        }
        const priceNow = option.isYes ? market.yesUsd : market.noUsd
        if (priceNow !== null && Math.abs(priceNow - option.priceUsd) > 0.05) {
          void list.refetch()
          throw new Error(`The price moved from ${cents(option.priceUsd)} to ${cents(priceNow)}. Check the new price and tap Bet again.`)
        }

        // Step 1: savings -> USDC, with a small buffer so the swap's minimum still covers the stake.
        onStage?.('swap')
        const probe = await getQuote(SAVINGS_MINT, USDC_MINT, '1000000', 10)
        const usdcPerShare = Number(probe.outAmount) / 1e6
        if (!(usdcPerShare > 0)) throw new Error('Could not price your savings right now. Try again.')
        const sharesIn = Math.ceil((stakeMicro / usdcPerShare) * 1.004)
        const spentUsd = (sharesIn / 1e6) * d.assetsPerShare
        if (spentUsd > d.spendableUsd + 1e-9) {
          throw new Error(`That needs $${spentUsd.toFixed(2)} of house money with the swap buffer; you have $${d.spendableUsd.toFixed(2)}.`)
        }
        const q = await getQuote(SAVINGS_MINT, USDC_MINT, String(sharesIn), 10)
        if (BigInt(String(q.otherAmountThreshold ?? 0)) < BigInt(stakeMicro)) throw new Error('The savings price moved. Try again.')
        const savingsBefore = d.savingsUsd
        const before = await snapshot()
        const usdcBefore = before?.[USDC_MINT]?.amount ?? d.balances?.[USDC_MINT]?.amount
        const { signature: swapSig } = await d.sendQuote(q)
        const swapLanding = await d.confirm(swapSig)
        const swapped = await d.freshBalances(USDC_MINT, usdcBefore)
        if (swapLanding === 'timeout' && !swapped.moved) throw d.notConfirmed(swapSig)
        await d.commit(
          (l) =>
            afterBetSwap(l, {
              week: isoWeek(new Date()),
              marketId: option.marketId,
              isYes: option.isYes,
              label: option.label,
              eventTitle: event.title,
              stakeUsd: usd,
              spentUsd,
              fromAdvanceUsd: fromAdvanceUsd(spentUsd, savingsBefore, l),
              usdcRaw: q.outAmount,
              swapSignature: swapSig,
              at: Date.now(),
              state: 'swapped',
            }),
          swapped.fresh,
        )

        // Step 2: the order. Its order and position accounts are saved before the wallet is
        // asked, and its signature as soon as the wallet returns it.
        onStage?.('order')
        let signed = false
        try {
          const built = await buildOrder(owner, option.marketId, option.isYes, String(stakeMicro))
          await d.commit((l) =>
            afterBetOrdering(l, swapSig, { orderPubkey: built.orderPubkey, positionPubkey: built.positionPubkey, orderAt: Date.now() }),
          )
          const pre = await snapshot()
          const usdcPre = pre?.[USDC_MINT]?.amount ?? swapped.fresh?.[USDC_MINT]?.amount
          const orderSig = await d.signAndSend(txFrom(built.transaction))
          signed = true
          await d.commit((l) => afterBetSigned(l, swapSig, orderSig))
          // confirm() throws "The transaction failed on chain…" when the order fails on Solana.
          const orderLanding = await d.confirm(orderSig)
          const ordered = await d.freshBalances(USDC_MINT, usdcPre)
          if (orderLanding === 'timeout' && !ordered.moved) {
            throw new Error('The bet is not confirmed yet and may still go through. Check Your bets in a minute before trying again.')
          }
          // The swap buffer (about 0.4%) stays in the wallet: offer it with the winnings to save.
          const leftover = BigInt(q.outAmount) - BigInt(stakeMicro)
          await d.commit(
            (l) =>
              afterWinnings(
                afterBetPlaced(l, swapSig, { orderSignature: orderSig, orderPubkey: built.orderPubkey, positionPubkey: built.positionPubkey }),
                leftover > BigInt(0) ? [{ mint: USDC_MINT, raw: leftover.toString(), usd: Number(leftover) / 1e6 }] : [],
              ),
            ordered.fresh,
          )
          onStage?.('filling')
          let status: OrderStatus = 'pending'
          for (let i = 0; i < 10; i++) {
            await sleep(3000)
            status = await orderStatus(built.orderPubkey)
            if (status === 'filled' || status === 'failed') break
          }
          void allPositions.refetch()
          void d.refresh()
          return { orderPubkey: built.orderPubkey, status, signature: orderSig }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          // Only when the bet surely did not go through is the USDC offered back right away.
          if (!signed || msg.startsWith('The transaction failed on chain')) {
            throw new Error(`${msg} The $${usd.toFixed(2)} is in your wallet as USDC: use "Put it back into savings" on this tab.`)
          }
          throw e
        }
      }),
    [d, owner, allowed, blockedReason, list, allPositions, snapshot],
  )

  // Did this bet's order go through? 'placed', 'never' (safe to return its USDC), or 'unsure'.
  const orderFate = useCallback(async (b: BetRecord): Promise<'placed' | 'never' | 'unsure'> => {
    if (!b.orderPubkey) return 'never' // the order was never built, so it was never signed
    try {
      if ((await orderStatus(b.orderPubkey, true)) !== 'pending') return 'placed'
    } catch {
      return 'unsure'
    }
    if (b.orderSignature) {
      const s = await signatureStatus(rpcUrl(), b.orderSignature)
      if (s === 'confirmed') return 'placed'
      if (s === 'failed') return 'never'
    }
    return Date.now() - (b.orderAt ?? 0) > LAND_WINDOW_MS ? 'never' : 'unsure'
  }, [])

  const returnStranded = useCallback<Predict['returnStranded']>(
    () =>
      d.exclusive(async () => {
        const l = d.ledgerRef.current
        if (!owner || !l) throw new Error('Still loading your savings')
        const back: BetRecord[] = []
        let skipped = 0
        for (const b of (l.bets ?? []).filter((x) => x.state === 'swapped')) {
          // A return swap already sent for it: count it once it landed, never send it twice.
          if (b.returnSignature) {
            const r = await signatureStatus(rpcUrl(), b.returnSignature)
            if (r === 'confirmed') {
              await d.commit((x) => afterBetsReturned(x, [b.swapSignature]))
              continue
            }
            if (r === 'unknown' && Date.now() - (b.returnAt ?? 0) <= LAND_WINDOW_MS) {
              skipped++
              continue
            }
          }
          const fate = await orderFate(b)
          if (fate === 'placed') {
            await d.commit((x) =>
              afterBetPlaced(x, b.swapSignature, { orderSignature: b.orderSignature, orderPubkey: b.orderPubkey, positionPubkey: b.positionPubkey }),
            )
            void allPositions.refetch()
          } else if (fate === 'unsure') skipped++
          else back.push(b)
        }
        if (!back.length) {
          if (skipped) throw new Error('The bet may still be going through. Check again in about 3 minutes.')
          void d.refresh()
          return { signature: null, skipped: 0 }
        }
        const snap = await snapshot()
        const before = snap?.[USDC_MINT]?.amount ?? d.balances?.[USDC_MINT]?.amount
        const want = back.reduce((s, b) => s + BigInt(b.usdcRaw || '0'), BigInt(0))
        const raw = minRaw(BigInt(before ?? '0'), want)
        if (raw <= BigInt(0)) throw new Error('There is no USDC left in the wallet to put back.')
        const sigs = back.map((b) => b.swapSignature)
        const { signature } = await d.send(USDC_MINT, SAVINGS_MINT, raw.toString())
        await d.commit((x) => afterBetsReturning(x, sigs, signature))
        const landing = await d.confirm(signature)
        const { fresh, moved } = await d.freshBalances(USDC_MINT, before)
        if (landing === 'timeout' && !moved) throw d.notConfirmed(signature)
        await d.commit((x) => afterBetsReturned(x, sigs), fresh)
        void d.refresh()
        return { signature, skipped }
      }),
    [d, owner, orderFate, allPositions, snapshot],
  )

  // Claim or sell: sign Jupiter's transaction, wait for a sale's order to fill, then record
  // what arrived as winnings to save. Late arrivals can be saved later (see saveJupUsd).
  const settle = useCallback(
    async (built: { transaction: string | null; orderPubkey?: string | null }, none: string) => {
      if (!owner) throw new Error('Connect a wallet first')
      if (!built.transaction) throw new Error(none)
      const before = (await snapshot()) ?? d.balances
      const signature = await d.signAndSend(txFrom(built.transaction))
      const landing = await d.confirm(signature)
      let filled = true
      if (built.orderPubkey) {
        filled = false
        for (let i = 0; i < 20; i++) {
          await sleep(3000)
          const st = await orderStatus(built.orderPubkey)
          if (st === 'filled') {
            filled = true
            break
          }
          if (st === 'failed') break
        }
      }
      const { fresh, items } = await arrivals(before)
      if (landing === 'timeout' && items.length === 0 && !filled) throw d.notConfirmed(signature)
      if (items.length) await d.commit((l) => afterWinnings(l, items), fresh)
      void allPositions.refetch()
      return { signature, arrivedUsd: items.reduce((s, x) => s + x.usd, 0), filled }
    },
    [d, owner, arrivals, allPositions, snapshot],
  )

  const claim = useCallback<Predict['claim']>(
    (p: PredictPosition) =>
      d.exclusive(async () => {
        const tx = await buildClaim(owner as string, p.pubkey)
        const r = await settle({ transaction: tx }, 'No claim needed: Jupiter pays this one into your wallet automatically.')
        return { signature: r.signature, arrivedUsd: r.arrivedUsd }
      }),
    [d, owner, settle],
  )

  const sell = useCallback<Predict['sell']>(
    (p: PredictPosition) => d.exclusive(async () => settle(await buildSell(owner as string, p.pubkey), 'Jupiter did not return a sale.')),
    [d, owner, settle],
  )

  const saveWinnings = useCallback<Predict['saveWinnings']>(
    () =>
      d.exclusive(async () => {
        const l = d.ledgerRef.current
        if (!owner || !l) throw new Error('Still loading your savings')
        const snap = (await snapshot()) ?? d.balances
        let last = ''
        for (const u of l.unsaved ?? []) {
          const before = snap?.[u.mint]?.amount
          const raw = minRaw(BigInt(before ?? '0'), BigInt(u.raw))
          if (raw <= BigInt(0)) {
            await d.commit((x) => ({ ...x, unsaved: (x.unsaved ?? []).filter((y) => y.mint !== u.mint) }))
            continue
          }
          const { quote, signature } = await d.send(u.mint, SAVINGS_MINT, raw.toString())
          const landing = await d.confirm(signature)
          const { fresh, moved } = await d.freshBalances(u.mint, before)
          if (landing === 'timeout' && !moved) throw d.notConfirmed(signature)
          const proceeds = (Number(quote.outAmount) / 1e6) * d.assetsPerShare
          await d.commit((x) => afterWinningsSaved(x, u.mint, proceeds), fresh)
          last = signature
        }
        if (!last) throw new Error('The winnings are no longer in this wallet.')
        void d.refresh()
        return { signature: last }
      }),
    [d, owner, snapshot],
  )

  // All JupUSD in the wallet into savings, as protected money (payouts often arrive as JupUSD).
  const saveJupUsd = useCallback<Predict['saveJupUsd']>(
    () =>
      d.exclusive(async () => {
        if (!owner || !d.ledgerRef.current) throw new Error('Still loading your savings')
        const snap = await snapshot()
        const before = snap?.[JUPUSD_MINT]?.amount ?? d.balances?.[JUPUSD_MINT]?.amount
        const raw = BigInt(before ?? '0')
        if (raw <= BigInt(0)) throw new Error('There is no JupUSD in this wallet.')
        const { quote, signature } = await d.send(JUPUSD_MINT, SAVINGS_MINT, raw.toString())
        const landing = await d.confirm(signature)
        const { fresh, moved } = await d.freshBalances(JUPUSD_MINT, before)
        if (landing === 'timeout' && !moved) throw d.notConfirmed(signature)
        const proceeds = (Number(quote.outAmount) / 1e6) * d.assetsPerShare
        await d.commit((x) => afterWalletSaved(x, JUPUSD_MINT, raw, proceeds), fresh)
        void d.refresh()
        return { signature }
      }),
    [d, owner, snapshot],
  )

  return {
    list: { data: list.data, isLoading: list.isLoading, error: (list.error as Error) ?? null, refetch: () => void list.refetch() },
    positions: {
      data: positionsData,
      isLoading: allPositions.isLoading,
      error: (allPositions.error as Error) ?? null,
      refetch: () => void allPositions.refetch(),
    },
    allowed,
    blockedReason,
    minUsd: PREDICT_MIN_USD,
    placeBet,
    strandedUsd: d.ledger ? strandedUsdOf(d.ledger) : 0,
    returnStranded,
    claim,
    sell,
    unsavedUsd: d.ledger ? unsavedUsdOf(d.ledger) : 0,
    saveWinnings,
    jupUsdInWallet: d.balances?.[JUPUSD_MINT]?.uiAmount ?? 0,
    saveJupUsd,
  }
}
