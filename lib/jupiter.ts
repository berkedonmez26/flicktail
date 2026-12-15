// Jupiter: the lending pool (savings) and the swaps that move money in and out of it.
//
// Savings are held as jlUSDC, Jupiter Lend's USDC deposit token. Its value in USDC grows as
// interest accrues. Jupiter's swap router routes straight into and out of jlUSDC, so every
// money action in the app is one ready-made swap transaction and one approval in the wallet:
//   add savings      USDC   -> jlUSDC
//   buy a card       jlUSDC -> small token   (only the house-money amount)
//   lock in a winner token  -> jlUSDC
//   withdraw         jlUSDC -> USDC
import { VersionedTransaction } from '@solana/web3.js'
import { Buffer } from 'buffer'

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const SAVINGS_MINT = '9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D'
// React Native's fetch never times out on its own; a stalled request must not freeze the app.
export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 20_000): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error('The network did not answer in time. Try again.')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

const API = 'https://lite-api.jup.ag'

export type LendInfo = {
  apyPct: number
  supplyPct: number
  rewardsPct: number
  assetsPerShare: number
  poolUsd: number
}

export async function getLendInfo(): Promise<LendInfo> {
  const res = await fetchWithTimeout(`${API}/lend/v1/earn/tokens`)
  if (!res.ok) throw new Error(`Jupiter Lend ${res.status}`)
  const list: any[] = await res.json()
  const t = list.find((x) => x.address === SAVINGS_MINT)
  if (!t) throw new Error('Jupiter Lend USDC pool not found')
  return {
    apyPct: Number(t.totalRate) / 100,
    supplyPct: Number(t.supplyRate) / 100,
    rewardsPct: Number(t.rewardsRate) / 100,
    assetsPerShare: Number(t.convertToAssets) / 1e6,
    poolUsd: Number(t.totalAssets) / 1e6,
  }
}

export type Balance = { amount: string; uiAmount: number }
export type Balances = Record<string, Balance>

export async function getBalances(owner: string): Promise<Balances> {
  const res = await fetchWithTimeout(`${API}/ultra/v1/balances/${owner}`)
  if (!res.ok) throw new Error(`Balances ${res.status}`)
  const body = await res.json()
  const out: Balances = {}
  for (const [mint, v] of Object.entries<any>(body || {})) {
    if (v && typeof v === 'object' && 'amount' in v) out[mint] = { amount: String(v.amount), uiAmount: Number(v.uiAmount) || 0 }
  }
  return out
}

export type Quote = {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  priceImpactPct: string
  routePlan: { swapInfo: { label?: string } }[]
  [k: string]: unknown
}

export async function getQuote(inputMint: string, outputMint: string, amount: string, slippageBps = 100): Promise<Quote> {
  const url = `${API}/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}&restrictIntermediateTokens=true`
  const res = await fetchWithTimeout(url)
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.outAmount) throw new Error(body?.error || `No route found (${res.status})`)
  return body as Quote
}

export async function buildSwap(quote: Quote, owner: string): Promise<VersionedTransaction> {
  const res = await fetchWithTimeout(`${API}/swap/v1/swap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: owner,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 300_000, priorityLevel: 'high' } },
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.swapTransaction) throw new Error(body?.error || `Could not build the transaction (${res.status})`)
  if (body.simulationError) {
    const e = body.simulationError
    throw new Error(`Jupiter's dry run failed: ${typeof e === 'string' ? e : e.error || JSON.stringify(e)}`)
  }
  return VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(body.swapTransaction, 'base64')))
}

// Shares of jlUSDC worth `usd` dollars, rounded down so a card never spends more than allowed.
export function usdToShares(usd: number, assetsPerShare: number): string {
  return String(Math.max(0, Math.floor((usd * 1e6) / assetsPerShare)))
}

export function routeLabel(q: Quote): string {
  return q.routePlan.map((r) => r.swapInfo?.label).filter(Boolean).join(' → ')
}
