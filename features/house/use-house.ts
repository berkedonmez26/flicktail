// Everything the screens need: live savings, house money, the ledger, and the four actions.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePredict } from '@/features/predict/use-predict'
import { useAppWallet } from '@/features/wallet/use-app-wallet'
import { Candidate, getCandidates, getPrices, getServerConfig, rpcUrl } from '@/lib/api'
import { waitForSignature } from '@/lib/confirm'
import type { VersionedTransaction } from '@solana/web3.js'
import { Balances, buildSwap, getBalances, getLendInfo, getQuote, Quote, SAVINGS_MINT, USDC_MINT, usdToShares } from '@/lib/jupiter'
import {
  advanceCapUsd,
  afterCard,
  afterDeposit,
  afterSale,
  afterWithdraw,
  daysToRepay,
  earnedUsd,
  fromAdvanceUsd,
  heldRaw,
  isoWeek,
  Ledger,
  minRaw,
  withPrincipalDelta,
  newLedger,
  reconcile,
  shortfallUsd,
  spendableUsd,
  weeklyInterestUsd,
  withAdvance,
} from '@/lib/ledger'

const ledgerKey = (owner: string) => `house-money:ledger:v1:${owner}`

async function loadLedger(owner: string): Promise<Ledger | null> {
  const raw = await AsyncStorage.getItem(ledgerKey(owner))
  return raw ? (JSON.parse(raw) as Ledger) : null
}

async function saveLedger(owner: string, l: Ledger) {
  await AsyncStorage.setItem(ledgerKey(owner), JSON.stringify(l))
}

export type TxResult = { signature: string; landing: 'confirmed' | 'failed' | 'timeout'; quote: Quote }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      (e) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}

export function useHouse() {
  const wallet = useAppWallet()
  const owner = wallet.address
  const qc = useQueryClient()

  const lend = useQuery({ queryKey: ['lend'], queryFn: getLendInfo, refetchInterval: 60_000 })
  const config = useQuery({ queryKey: ['config'], queryFn: getServerConfig, staleTime: 10 * 60_000 })
  const candidates = useQuery({ queryKey: ['candidates'], queryFn: getCandidates, staleTime: 10 * 60_000 })
  const balances = useQuery({
    queryKey: ['balances', owner],
    queryFn: () => getBalances(owner as string),
    enabled: !!owner,
    refetchInterval: 20_000,
  })
  const storedLedger = useQuery({ queryKey: ['ledger', owner], queryFn: () => loadLedger(owner as string), enabled: !!owner })

  const assetsPerShare = lend.data?.assetsPerShare ?? 1
  const apyPct = lend.data?.apyPct ?? 0
  const advanceWeeks = config.data?.advanceWeeks ?? 26
  const savingsShares = balances.data?.[SAVINGS_MINT]?.uiAmount ?? 0
  const savingsUsd = savingsShares * assetsPerShare
  const walletUsdc = balances.data?.[USDC_MINT]?.uiAmount ?? 0
  const walletSol = balances.data?.SOL?.uiAmount ?? 0
  const ready = !!owner && balances.isSuccess && lend.isSuccess && storedLedger.isSuccess

  const [ledger, setLedgerState] = useState<Ledger | null>(null)
  // The latest ledger, so every update builds on it even if another action changed it meanwhile.
  const ledgerRef = useRef<Ledger | null>(null)
  const setLedger = useCallback((l: Ledger | null) => {
    ledgerRef.current = l
    setLedgerState(l)
  }, [])

  // One money transaction at a time, across all screens.
  const [pending, setPending] = useState<null | 'wallet' | 'confirming'>(null)
  const inFlight = useRef(false)

  // First sight of a wallet: start a ledger where everything already saved counts as protected.
  useEffect(() => {
    if (!owner) {
      setLedger(null)
      return
    }
    // Never reconcile mid-transaction: balances can change before the action records itself.
    if (!ready || inFlight.current) return
    const base = storedLedger.data ?? newLedger(savingsUsd)
    const next = reconcile(base, savingsUsd, balances.dataUpdatedAt)
    if (!storedLedger.data || next !== base) void saveLedger(owner, next)
    setLedger(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, ready, storedLedger.data, savingsUsd, balances.dataUpdatedAt, pending])

  // Apply a change to the latest ledger and save it. With fresh balances, both land in the
  // same render, so the screen never mixes the new ledger with old balances.
  const commit = useCallback(
    async (update: (l: Ledger) => Ledger, fresh?: Balances) => {
      const current = ledgerRef.current
      if (!owner || !current) return
      const stamped = { ...update(current), updatedAt: Date.now() }
      if (fresh) qc.setQueryData(['balances', owner], fresh)
      qc.setQueryData(['ledger', owner], stamped)
      setLedger(stamped)
      await saveLedger(owner, stamped)
    },
    [owner, qc, setLedger],
  )

  // After a swap, wait (up to ~15 s) until the balance service shows the change.
  const freshBalances = useCallback(
    async (mint: string, before: string | undefined): Promise<{ fresh?: Balances; moved: boolean }> => {
      if (!owner) return { moved: false }
      let latest: Balances | undefined
      for (let i = 0; i < 10; i++) {
        try {
          latest = await getBalances(owner)
          if ((latest[mint]?.amount ?? '0') !== (before ?? '0')) return { fresh: latest, moved: true }
        } catch {
          // keep trying
        }
        await sleep(1500)
      }
      return { fresh: latest, moved: false }
    },
    [owner],
  )

  // A deposit that is signed but not yet visible in balances, so the screen does not show it
  // as a shortfall while it confirms.
  const [incomingUsd, setIncomingUsd] = useState(0)

  const numbers = useMemo(() => {
    if (!ledger) return null
    const seen = savingsUsd + incomingUsd
    return {
      principalUsd: ledger.principalUsd,
      earnedUsd: earnedUsd(seen, ledger),
      spendableUsd: incomingUsd > 0 ? 0 : spendableUsd(savingsUsd, ledger, apyPct, advanceWeeks),
      advanceCapUsd: advanceCapUsd(withAdvance(ledger, true), apyPct, advanceWeeks),
      advanceRoomUsd: advanceCapUsd(ledger, apyPct, advanceWeeks),
      shortfallUsd: shortfallUsd(seen, ledger),
      daysToRepay: daysToRepay(seen, ledger, apyPct),
      weeklyInterestUsd: weeklyInterestUsd(ledger.principalUsd, apyPct),
    }
  }, [ledger, savingsUsd, incomingUsd, apyPct, advanceWeeks])

  const refresh = useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['balances', owner] }),
      qc.invalidateQueries({ queryKey: ['lend'] }),
    ])
  }, [qc, owner])

  // Wraps one money action: blocks a second one until this one is fully recorded.
  const exclusive = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    if (inFlight.current) throw new Error('Another transaction is still confirming. Wait for it to finish.')
    inFlight.current = true
    setPending('wallet')
    try {
      return await fn()
    } finally {
      inFlight.current = false
      setPending(null)
    }
  }, [])

  // Quote, build and have the wallet sign and send. Returns as soon as there is a signature.
  // Have the wallet sign and send a transaction (3-minute limit), then mark it as confirming.
  const signAndSend = useCallback(
    async (tx: VersionedTransaction): Promise<string> => {
      setPending('wallet')
      const signature = await withTimeout(
        wallet.signAndSend(tx),
        180_000,
        'The wallet did not answer within 3 minutes. If it sent the transaction, check Solscan before trying again.',
      )
      setPending('confirming')
      return signature
    },
    [wallet],
  )

  const sendQuote = useCallback(
    async (quote: Quote): Promise<{ quote: Quote; signature: string }> => {
      if (!owner) throw new Error('Connect a wallet first')
      const tx = await buildSwap(quote, owner)
      return { quote, signature: await signAndSend(tx) }
    },
    [owner, signAndSend],
  )

  // Quote, build and have the wallet sign and send. Returns as soon as there is a signature.
  const send = useCallback(
    async (inputMint: string, outputMint: string, amount: string): Promise<{ quote: Quote; signature: string }> => {
      if (!owner) throw new Error('Connect a wallet first')
      const slippage = config.data?.slippageBps ?? 100
      return sendQuote(await getQuote(inputMint, outputMint, amount, slippage))
    },
    [owner, sendQuote, config.data?.slippageBps],
  )

  const confirm = useCallback(async (signature: string) => {
    const landing = await waitForSignature(rpcUrl(), signature)
    if (landing === 'failed') throw new Error(`The transaction failed on chain (${signature.slice(0, 8)}…). Nothing was spent.`)
    return landing
  }, [])

  const notConfirmed = (signature: string) =>
    new Error(`Not confirmed after about 90 seconds (${signature.slice(0, 8)}…), so nothing was recorded. Check it on Solscan before trying again.`)

  const deposit = useCallback(
    (usd: number) =>
      exclusive(async (): Promise<TxResult> => {
        if (!ledgerRef.current) throw new Error('Still loading your savings')
        if (!(usd > 0)) throw new Error('Enter an amount')
        if (usd > walletUsdc + 1e-9) throw new Error(`You have ${walletUsdc.toFixed(2)} USDC in this wallet`)
        const before = balances.data?.[SAVINGS_MINT]?.amount
        const { quote, signature } = await send(USDC_MINT, SAVINGS_MINT, String(Math.floor(usd * 1e6 + 1e-6)))
        // Count the deposit as yours the moment it is signed, so closing the app while it
        // confirms can never turn it into house money.
        const addedUsd = (Number(quote.outAmount) / 1e6) * assetsPerShare
        await commit((l) => afterDeposit(l, addedUsd))
        setIncomingUsd(addedUsd)
        try {
          let landing: TxResult['landing']
          try {
            landing = await confirm(signature)
          } catch (e) {
            await commit((l) => withPrincipalDelta(l, -addedUsd))
            throw e
          }
          const { fresh } = await freshBalances(SAVINGS_MINT, before)
          await commit((l) => l, fresh)
          return { signature, landing, quote }
        } finally {
          setIncomingUsd(0)
          void refresh()
        }
      }),
    [exclusive, walletUsdc, balances.data, send, assetsPerShare, commit, confirm, freshBalances, refresh],
  )

  const withdraw = useCallback(
    (usd: number | 'all') =>
      exclusive(async (): Promise<TxResult> => {
        if (!ledgerRef.current) throw new Error('Still loading your savings')
        const shares = usd === 'all' ? balances.data?.[SAVINGS_MINT]?.amount ?? '0' : usdToShares(usd, assetsPerShare)
        if (!(Number(shares) > 0)) throw new Error('Nothing to withdraw')
        const usdOut = usd === 'all' ? savingsUsd : usd
        const before = balances.data?.[SAVINGS_MINT]?.amount
        const { quote, signature } = await send(SAVINGS_MINT, USDC_MINT, shares)
        const landing = await confirm(signature)
        const { fresh, moved } = await freshBalances(SAVINGS_MINT, before)
        if (landing === 'timeout' && !moved) throw notConfirmed(signature)
        await commit((l) => afterWithdraw(l, usdOut, Math.max(0, savingsUsd - usdOut)), fresh)
        void refresh()
        return { signature, landing, quote }
      }),
    [exclusive, balances.data, assetsPerShare, savingsUsd, send, confirm, freshBalances, commit, refresh],
  )

  const buyCard = useCallback(
    (c: Candidate, usd: number) =>
      exclusive(async (): Promise<TxResult> => {
        if (!ledgerRef.current || !numbers) throw new Error('Still loading your savings')
        if (!(usd > 0)) throw new Error('Pick an amount')
        if (usd > numbers.spendableUsd + 1e-9) throw new Error('That is more than your house money')
        const savingsBefore = savingsUsd
        const before = balances.data?.[c.mint]?.amount
        const { quote, signature } = await send(SAVINGS_MINT, c.mint, usdToShares(usd, assetsPerShare))
        const landing = await confirm(signature)
        const { fresh, moved } = await freshBalances(c.mint, before)
        if (landing === 'timeout' && !moved) throw notConfirmed(signature)
        await commit(
          (l) =>
            afterCard(l, {
              week: isoWeek(new Date()),
              mint: c.mint,
              symbol: c.symbol,
              image: c.image,
              decimals: c.decimals,
              spentUsd: usd,
              fromAdvanceUsd: fromAdvanceUsd(usd, savingsBefore, l),
              tokenAmount: Number(quote.outAmount) / 10 ** c.decimals,
              tokenRaw: quote.outAmount,
              signature,
              at: Date.now(),
            }),
          fresh,
        )
        void refresh()
        return { signature, landing, quote }
      }),
    [exclusive, numbers, balances.data, send, assetsPerShare, confirm, freshBalances, commit, savingsUsd, refresh],
  )

  const sell = useCallback(
    (mint: string, into: 'savings' | 'usdc') =>
      exclusive(async (): Promise<TxResult> => {
        const l0 = ledgerRef.current
        if (!l0) throw new Error('Still loading your savings')
        // Sell only what the cards bought, never tokens the wallet held before.
        const before = balances.data?.[mint]?.amount
        const raw = minRaw(BigInt(before ?? '0'), heldRaw(l0, mint))
        if (raw <= BigInt(0)) throw new Error('None of this token is left in your wallet')
        const { quote, signature } = await send(mint, into === 'savings' ? SAVINGS_MINT : USDC_MINT, raw.toString())
        const landing = await confirm(signature)
        const { fresh, moved } = await freshBalances(mint, before)
        if (landing === 'timeout' && !moved) throw notConfirmed(signature)
        const out = Number(quote.outAmount) / 1e6
        const symbol = l0.cards.find((c) => c.mint === mint)?.symbol ?? ''
        const sale = { mint, symbol, into, signature, at: Date.now(), proceedsUsd: into === 'savings' ? out * assetsPerShare : out }
        await commit((l) => afterSale(l, sale), fresh)
        void refresh()
        return { signature, landing, quote }
      }),
    [exclusive, balances.data, send, confirm, freshBalances, commit, assetsPerShare, refresh],
  )

  const setAdvance = useCallback(
    async (on: boolean) => {
      await commit((l) => withAdvance(l, on))
    },
    [commit],
  )

  const predict = usePredict({
    owner,
    readOnly: !!wallet.readOnly,
    balances: balances.data,
    ledger,
    ledgerRef,
    spendableUsd: numbers?.spendableUsd ?? 0,
    savingsUsd,
    assetsPerShare,
    exclusive,
    signAndSend,
    sendQuote,
    send,
    confirm,
    freshBalances,
    commit,
    refresh,
    notConfirmed,
  })

  const bagMints = useMemo(() => [...new Set((ledger?.cards ?? []).map((c) => c.mint))], [ledger])
  const prices = useQuery({
    queryKey: ['prices', bagMints.join(',')],
    queryFn: () => getPrices(bagMints),
    enabled: bagMints.length > 0,
    refetchInterval: 60_000,
  })

  return {
    wallet,
    owner,
    lend,
    config,
    candidates,
    balances,
    prices,
    ledger,
    numbers,
    savingsUsd,
    walletUsdc,
    walletSol,
    apyPct,
    assetsPerShare,
    advanceWeeks,
    loading: !!owner && !ledger,
    pending,
    predict,
    deposit,
    withdraw,
    buyCard,
    sell,
    setAdvance,
    refresh,
  }
}

export type House = ReturnType<typeof useHouse>
