import { fetchWithTimeout } from './jupiter'
// Calls to the Flicktail price server, which holds the CoinGecko API key.
import { Platform } from 'react-native'

const fromEnv = (process.env.EXPO_PUBLIC_SERVER_URL || '').replace(/\/+$/, '')
const FALLBACK_SERVER = 'https://house-money-server.vercel.app'

// On the web build the server is the same site; on Android it is the deployed address.
export const SERVER_URL = Platform.OS === 'web' ? fromEnv : fromEnv || FALLBACK_SERVER

export function rpcUrl(): string {
  if (Platform.OS === 'web' && !fromEnv && typeof window !== 'undefined') return `${window.location.origin}/api/rpc`
  return `${SERVER_URL}/api/rpc`
}

export async function getJson<T>(path: string, timeoutMs?: number): Promise<T> {
  const res = await fetchWithTimeout(`${SERVER_URL}${path}`, {}, timeoutMs)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error || `Server ${res.status}`)
  return body as T
}

export type Check = { id: string; label: string; value: unknown; pass: boolean }

export type Candidate = {
  mint: string
  symbol: string
  name: string
  image: string | null
  decimals: number
  coingeckoId: string | null
  poolAddress: string
  poolName: string
  dex: string | null
  priceUsd: number
  change24h: number | null
  liquidityUsd: number
  volume24hUsd: number
  fdvUsd: number | null
  marketCapUsd: number | null
  poolAgeDays: number
  traders24h: number | null
  holders: number | null
  top10Pct: number | null
  gtScore: number | null
  exitLossPct: number | null
  checks: Check[]
}

export type Candidates = {
  updatedAt: string
  scanned: number
  passed: Candidate[]
  rejected: { symbol: string; mint: string; reason: string }[]
  rules: Record<string, number>
}

export type Prices = { updatedAt: string; prices: Record<string, { usd: number | null; change24h: number | null }> }
export type ServerConfig = { advanceWeeks: number; cardMinUsd: number; cardMaxUsd: number; slippageBps: number }

export const getCandidates = () => getJson<Candidates>('/api/candidates')
export const getPrices = (mints: string[]) => getJson<Prices>(`/api/prices?mints=${mints.join(',')}`)
export const getServerConfig = () =>
  getJson<ServerConfig>('/api/config').catch(() => ({ advanceWeeks: 26, cardMinUsd: 0.05, cardMaxUsd: 25, slippageBps: 100 }))
