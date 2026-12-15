// Jupiter prediction API (Polymarket markets on Solana). Orders, claims and sales are built
// from the phone itself, so Jupiter checks the user's own IP region.
import { VersionedTransaction } from '@solana/web3.js'
import { Buffer } from 'buffer'
import type { OrderStatus, PredictList, PredictPosition } from '@/features/predict/types'
import { getJson } from './api'
import { fetchWithTimeout } from './jupiter'

const API = 'https://api.jup.ag/prediction/v1'
export const JUPUSD_MINT = 'JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD'
export const PREDICT_MIN_USD = 5

// No API key in the app: anything bundled here would be public.
const headers = (): Record<string, string> => ({ 'Content-Type': 'application/json' })

async function call<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const res = await fetchWithTimeout(`${API}${path}`, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    // not JSON
  }
  if (!res.ok) {
    const msg = json?.message || json?.error || text || `HTTP ${res.status}`
    const code = json?.code || json?.type
    if (code === 'unsupported_region' || /unsupported.region/i.test(String(msg))) {
      throw new Error('Jupiter does not allow prediction bets from your region.')
    }
    if (res.status === 429) throw new Error('Jupiter is busy right now. Try again in a few seconds.')
    throw new Error(`Jupiter: ${String(msg).slice(0, 160)}`)
  }
  return json as T
}

// A cold list takes the server about 15 s to gather from Jupiter, so allow longer than usual.
export const getPredictList = () => getJson<PredictList>('/api/predict', 45_000)

// Fresh state of one market right before betting.
export async function getMarket(marketId: string): Promise<{ open: boolean; yesUsd: number | null; noUsd: number | null }> {
  const r = await call<any>('GET', `/markets/${marketId}`)
  const m = r?.data ?? r ?? {}
  const p = m.pricing ?? m
  const price = (v: unknown) => (v == null || v === '' || !Number(v) ? null : Number(v) / 1e6)
  return { open: String(m.status ?? '').toLowerCase() === 'open', yesUsd: price(p.buyYesPriceUsd), noUsd: price(p.buyNoPriceUsd) }
}

export function txFrom(b64: string): VersionedTransaction {
  return VersionedTransaction.deserialize(Uint8Array.from(Buffer.from(b64, 'base64')))
}

export type BuiltOrder = { transaction: string; orderPubkey: string; positionPubkey: string; contracts: number; feeUsd: number | null }

export async function buildOrder(owner: string, marketId: string, isYes: boolean, depositMicro: string): Promise<BuiltOrder> {
  const r = await call<any>('POST', '/orders', {
    ownerPubkey: owner,
    marketId,
    isYes,
    isBuy: true,
    depositAmount: depositMicro,
    depositMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  })
  const o = r?.order ?? {}
  if (!r?.transaction || !o.orderPubkey) throw new Error('Jupiter did not return an order to sign.')
  const signers: string[] = r.requiredSigners ?? o.requiredSigners ?? [owner]
  if (signers.some((s) => s !== owner)) throw new Error('This order needs an extra signer the app does not support.')
  return {
    transaction: r.transaction,
    orderPubkey: o.orderPubkey,
    positionPubkey: o.positionPubkey,
    contracts: Number(o.contractsDecimal ?? (o.contractsMicro ? Number(o.contractsMicro) / 1e6 : o.contracts ?? 0)),
    feeUsd: o.estimatedTotalFeeUsd != null ? Number(o.estimatedTotalFeeUsd) / 1e6 : null,
  }
}

// 'pending' means Jupiter has no record of the order (yet). With strict, any other error is
// thrown instead of read as 'pending', for decisions that move money.
export async function orderStatus(orderPubkey: string, strict = false): Promise<OrderStatus> {
  try {
    const r = await call<any>('GET', `/orders/status/${orderPubkey}`)
    const s = String(r?.status ?? r?.data?.status ?? r?.order?.status ?? '').toLowerCase()
    return (['created', 'partiallyfilled', 'filled', 'failed'].includes(s) ? s : 'pending') as OrderStatus
  } catch (e) {
    if (!strict || /no order history|not found|404/i.test(String((e as Error)?.message))) return 'pending'
    throw e
  }
}

const micro = (v: unknown): number | null => (v == null || v === '' ? null : Number(v) / 1e6)

export async function getPositions(owner: string): Promise<PredictPosition[]> {
  const r = await call<any>('GET', `/positions?ownerPubkey=${owner}`)
  const rows: any[] = Array.isArray(r?.data) ? r.data : []
  return rows.map((p) => {
    const m = p.marketMetadata ?? {}
    const e = p.eventMetadata ?? {}
    const side = p.isYes ? 'yes' : 'no'
    const result = m.result ? String(m.result).toLowerCase() : null
    const status = String(m.status ?? '').toLowerCase()
    const state: PredictPosition['state'] = p.claimed
      ? 'claimed'
      : p.claimable
        ? 'won'
        : status === 'cancelled'
          ? 'cancelled'
          : result && result !== side
            ? 'lost'
            : result === side
              ? 'won'
              : status === 'closed'
                ? 'awaiting'
                : 'open'
    const close = m.closeTime == null ? null : Number(m.closeTime)
    return {
      pubkey: String(p.pubkey),
      marketId: String(p.marketId ?? m.marketId ?? ''),
      isYes: !!p.isYes,
      contracts: Number(p.contractsDecimal ?? 0),
      costUsd: micro(p.totalCostUsd) ?? 0,
      valueUsd: micro(p.valueUsd),
      pnlUsd: micro(p.pnlUsd),
      payoutUsd: micro(p.payoutUsd),
      claimable: !!p.claimable,
      claimed: !!p.claimed,
      state,
      title: String(m.title ?? ''),
      eventTitle: String(e.title ?? ''),
      imageUrl: e.imageUrl ?? null,
      closeTime: close == null || Number.isNaN(close) ? null : close < 1e12 ? close * 1000 : close,
    }
  })
}

// Returns a transaction to sign, or null when Jupiter says no claim is needed.
export async function buildClaim(owner: string, positionPubkey: string): Promise<string | null> {
  const r = await call<any>('POST', `/positions/${positionPubkey}/claim`, { ownerPubkey: owner })
  return r?.transaction ?? null
}

// A sale is an order too: Jupiter's keeper fills it a little after the transaction lands.
export async function buildSell(owner: string, positionPubkey: string): Promise<{ transaction: string; orderPubkey: string | null }> {
  const r = await call<any>('DELETE', `/positions/${positionPubkey}`, { ownerPubkey: owner })
  const one = r?.transaction ? r : r?.data?.[0]
  if (!one?.transaction) throw new Error('Jupiter did not return a sale to sign.')
  const signers: string[] = one.requiredSigners ?? one.order?.requiredSigners ?? [owner]
  if (signers.some((s) => s !== owner)) throw new Error('This sale needs an extra signer the app does not support.')
  return { transaction: one.transaction, orderPubkey: one.order?.orderPubkey ?? null }
}
