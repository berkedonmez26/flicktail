// GET /api/prices?mints=<mint>,<mint>
// Live USD prices and 24h change for the tokens in a user's bag (CoinGecko on-chain simple price).
import { cg, cached } from '../lib/coingecko.js'
import { cors, queryOf, sendJson } from '../lib/http.js'

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export default async function handler(req, res) {
  if (cors(req, res)) return
  const mints = String(queryOf(req).mints || '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => MINT.test(m))
    .slice(0, 30)
  if (mints.length === 0) return sendJson(res, 400, { error: 'pass ?mints=<mint>,<mint>' })
  try {
    const key = mints.slice().sort().join(',')
    const body = await cached('prices:' + key, 60 * 1000, () =>
      cg(`/onchain/simple/networks/solana/token_price/${key}?include_24hr_price_change=true`),
    )
    const attrs = body?.data?.attributes || {}
    const prices = {}
    for (const m of mints) {
      const p = attrs.token_prices?.[m] ?? attrs.token_prices?.[m.toLowerCase()]
      const c = attrs.h24_price_change_percentage?.[m] ?? attrs.h24_price_change_percentage?.[m.toLowerCase()]
      prices[m] = { usd: p == null ? null : Number(p), change24h: c == null ? null : Number(c) }
    }
    sendJson(res, 200, { updatedAt: new Date().toISOString(), prices }, 60)
  } catch (e) {
    sendJson(res, 502, { error: String(e.message || e) })
  }
}
