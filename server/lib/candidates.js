// Builds the list of small Solana tokens that may appear on a weekly card.
// Every number comes from CoinGecko's on-chain API, except the exit check, which asks
// Jupiter what selling $5 of the token would return right now.

import { cg, coingeckoMode, mapLimit } from './coingecko.js'

export const RULES = {
  minLiquidityUsd: 50_000,
  minPoolAgeDays: 7,
  minVolume24hUsd: 25_000,
  maxFdvUsd: 500_000_000,
  maxTop10Pct: 35,
  maxExitLossPct: 3,
}

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const JUP = 'https://lite-api.jup.ag/swap/v1/quote'

// Majors, stablecoins, staked SOL and wrapped assets are not "small tokens".
const EXCLUDED_SYMBOLS = new Set([
  'SOL', 'WSOL', 'USDC', 'USDT', 'USDS', 'PYUSD', 'USDG', 'JUPUSD', 'USDGO', 'EURC', 'FDUSD', 'USDE', 'USD1',
  'JITOSOL', 'MSOL', 'BSOL', 'JUPSOL', 'INF', 'BNSOL', 'HSOL', 'DSOL', 'JSOL', 'VSOL', 'PSOL', 'SSOL',
  'CBBTC', 'WBTC', 'ZBTC', 'XBTC', 'WETH', 'ETH', 'XAUT', 'XAUT0', 'PAXG', 'JLUSDC',
])

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function tokenIdToMint(id) {
  return typeof id === 'string' && id.startsWith('solana_') ? id.slice('solana_'.length) : null
}

async function fetchPools() {
  const paths = [
    '/onchain/networks/solana/trending_pools?include=base_token&page=1&duration=24h',
    '/onchain/networks/solana/trending_pools?include=base_token&page=2&duration=24h',
    '/onchain/networks/solana/trending_pools?include=base_token&page=3&duration=24h',
    '/onchain/networks/solana/pools?include=base_token&page=1&sort=h24_tx_count_desc',
    '/onchain/networks/solana/pools?include=base_token&page=2&sort=h24_tx_count_desc',
  ]
  const pages = await mapLimit(paths, 3, (p) => cg(p))
  const tokens = new Map()
  const pools = []
  for (const page of pages) {
    if (!page || page.error) continue
    for (const inc of page.included || []) {
      if (inc.type === 'token') tokens.set(inc.id, inc.attributes)
    }
    for (const p of page.data || []) pools.push(p)
  }
  return { pools, tokens, pagesOk: pages.filter((p) => p && !p.error).length }
}

function poolRow(p, tokens) {
  const a = p.attributes || {}
  const baseId = p.relationships?.base_token?.data?.id
  const t = tokens.get(baseId) || {}
  const created = a.pool_created_at ? Date.parse(a.pool_created_at) : NaN
  return {
    mint: tokenIdToMint(baseId),
    symbol: (t.symbol || (a.name || '').split(' / ')[0] || '?').trim(),
    name: t.name || a.name || '',
    image: t.image_url && t.image_url !== 'missing.png' ? t.image_url : null,
    decimals: num(t.decimals),
    coingeckoId: t.coingecko_coin_id || null,
    poolAddress: a.address,
    poolName: a.name,
    dex: p.relationships?.dex?.data?.id || null,
    priceUsd: num(a.base_token_price_usd),
    change24h: num(a.price_change_percentage?.h24),
    liquidityUsd: num(a.reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    poolAgeDays: Number.isFinite(created) ? (Date.now() - created) / 86_400_000 : null,
    traders24h: num(a.transactions?.h24?.unique_traders),
  }
}

function firstPoolFailure(r) {
  if (!r.mint) return 'not a Solana token'
  if (EXCLUDED_SYMBOLS.has(r.symbol.toUpperCase())) return 'major or stable token'
  if (r.liquidityUsd === null || r.liquidityUsd < RULES.minLiquidityUsd) return `liquidity under $${RULES.minLiquidityUsd / 1000}k`
  if (r.poolAgeDays === null || r.poolAgeDays < RULES.minPoolAgeDays) return `pool younger than ${RULES.minPoolAgeDays} days`
  if (r.volume24hUsd === null || r.volume24hUsd < RULES.minVolume24hUsd) return `24h volume under $${RULES.minVolume24hUsd / 1000}k`
  if (r.fdvUsd !== null && r.fdvUsd > RULES.maxFdvUsd) return 'too large to be a small token'
  if (r.priceUsd === null || r.decimals === null) return 'no price'
  return null
}

// Returns the loss in percent, null when Jupiter has no usable route (a real fail),
// or undefined when Jupiter could not answer right now (rate limit, server error, timeout).
async function exitLossPct(r) {
  const usd = 5
  const amount = Math.round((usd / r.priceUsd) * 10 ** r.decimals)
  if (!Number.isFinite(amount) || amount <= 0) return null
  const url = `${JUP}?inputMint=${r.mint}&outputMint=${USDC}&amount=${amount}&slippageBps=100&restrictIntermediateTokens=true`
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((ok) => setTimeout(ok, 1500))
    let res
    try {
      res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5000) })
    } catch {
      continue
    }
    if (res.status === 429 || res.status >= 500) continue
    if (!res.ok) return null
    const q = await res.json().catch(() => undefined)
    if (q === undefined) continue
    const out = Number(q?.outAmount) / 1e6
    return Number.isFinite(out) ? Math.max(0, (1 - out / usd) * 100) : null
  }
  return undefined
}

export async function buildCandidates() {
  const { pools, tokens, pagesOk } = await fetchPools()
  if (pagesOk === 0) throw new Error('CoinGecko on-chain data unavailable')

  // Keep the most liquid pool per token.
  const byMint = new Map()
  for (const p of pools) {
    const r = poolRow(p, tokens)
    if (!r.mint) continue
    const prev = byMint.get(r.mint)
    if (!prev || (r.liquidityUsd || 0) > (prev.liquidityUsd || 0)) byMint.set(r.mint, r)
  }
  const rows = [...byMint.values()]

  const rejected = []
  const stage1 = []
  for (const r of rows) {
    const why = firstPoolFailure(r)
    if (why) rejected.push({ symbol: r.symbol, mint: r.mint, reason: why })
    else stage1.push(r)
  }
  stage1.sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0))
  // With a paid key, check more tokens so a card can usually offer three. The plan is known
  // once fetchPools() has succeeded; a Demo key gets the same 30 calls a minute as no key.
  const fast = coingeckoMode() === 'pro'
  const shortlist = stage1.slice(0, fast ? 24 : 14)
  for (const r of stage1.slice(shortlist.length)) {
    rejected.push({ symbol: r.symbol, mint: r.mint, reason: `not in the top ${shortlist.length} by volume today` })
  }

  const [infos, exits] = await Promise.all([
    mapLimit(shortlist, fast ? 6 : 1, async (r) => {
      // The keyless API and Demo keys allow about 30 calls a minute; pace them.
      if (!fast) await new Promise((ok) => setTimeout(ok, 2100))
      return cg(`/onchain/networks/solana/tokens/${r.mint}/info`)
    }),
    mapLimit(shortlist, 4, (r) => exitLossPct(r)),
  ])

  // degraded: an upstream error (not a real check result) kept a token off the list.
  // cached() then keeps a longer earlier list, and the reply is cached only briefly.
  let degraded = false
  const passed = []
  shortlist.forEach((r, i) => {
    const info = infos[i]?.data?.attributes
    if (!info) {
      if (infos[i]?.error && !/ 404:/.test(infos[i].error)) degraded = true
      rejected.push({ symbol: r.symbol, mint: r.mint, reason: 'no token safety data' })
      return
    }
    const top10 = num(info.holders?.distribution_percentage?.top_10)
    const unmeasured = exits[i] === undefined || exits[i]?.error !== undefined
    const exit = typeof exits[i] === 'number' ? exits[i] : null
    const checks = [
      { id: 'liquidity', label: 'Enough liquidity to sell', value: r.liquidityUsd, pass: true },
      { id: 'age', label: `Pool older than ${RULES.minPoolAgeDays} days`, value: r.poolAgeDays, pass: true },
      { id: 'volume', label: 'Traded actively in the last 24h', value: r.volume24hUsd, pass: true },
      { id: 'mint', label: 'Nobody can mint more', value: info.mint_authority, pass: info.mint_authority === 'no' },
      { id: 'freeze', label: 'Nobody can freeze your tokens', value: info.freeze_authority, pass: info.freeze_authority === 'no' },
      { id: 'honeypot', label: 'Not flagged as a trap', value: info.is_honeypot, pass: info.is_honeypot !== 'yes' && info.is_honeypot !== true },
      { id: 'holders', label: `Top 10 holders own ${RULES.maxTop10Pct}% or less`, value: top10, pass: top10 !== null && top10 <= RULES.maxTop10Pct },
      { id: 'exit', label: `Selling $5 loses under ${RULES.maxExitLossPct}%`, value: exit, pass: exit !== null && exit < RULES.maxExitLossPct },
    ]
    const failed = checks.find((c) => !c.pass)
    if (failed && failed.id === 'exit' && unmeasured) {
      // Every other check passed, but Jupiter did not answer: not a fail, just unknown right now.
      degraded = true
      rejected.push({ symbol: r.symbol, mint: r.mint, reason: 'no exit quote right now' })
      return
    }
    if (failed) {
      rejected.push({ symbol: r.symbol, mint: r.mint, reason: `failed: ${failed.label.toLowerCase()}` })
      return
    }
    passed.push({
      ...r,
      image: r.image || (info.image_url && info.image_url !== 'missing.png' ? info.image_url : null),
      holders: num(info.holders?.count),
      top10Pct: top10,
      gtScore: num(info.gt_score),
      exitLossPct: exit,
      checks,
    })
  })

  return {
    updatedAt: new Date().toISOString(),
    rules: RULES,
    scanned: rows.length,
    degraded,
    passed,
    rejected: [
      ...rejected.filter((r) => r.reason.startsWith('failed') || r.reason.startsWith('no token')),
      ...rejected.filter((r) => !(r.reason.startsWith('failed') || r.reason.startsWith('no token'))),
    ].slice(0, 60),
  }
}
