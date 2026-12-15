// CoinGecko access for the Flicktail server.
// The API key lives only here, in the server's environment, and never reaches the app.
// With COINGECKO_API_KEY set, requests go to the paid API (pro-api.coingecko.com, header
// x-cg-pro-api-key). A Demo key is detected and used on api.coingecko.com instead.
// Without any key the server still runs on CoinGecko's keyless public endpoints
// (GeckoTerminal for on-chain data), which is how it is tested locally.

const PRO = 'https://pro-api.coingecko.com/api/v3'
const DEMO = 'https://api.coingecko.com/api/v3'
const PUBLIC = 'https://api.coingecko.com/api/v3'
const GT = 'https://api.geckoterminal.com/api/v2'

let detectedPlan = null

function key() {
  return (process.env.COINGECKO_API_KEY || '').trim()
}

export function coingeckoMode() {
  if (!key()) return 'public'
  return detectedPlan || (process.env.COINGECKO_API_PLAN || 'pro').toLowerCase()
}

async function getJson(url, headers, attempt = 0) {
  // A stalled request fails after 8 s, so cached() can serve the last good answer in time.
  const res = await fetch(url, { headers: { accept: 'application/json', ...headers }, signal: AbortSignal.timeout(8000) })
  if (res.status === 429 && attempt < 2) {
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
    return getJson(url, headers, attempt + 1)
  }
  const text = await res.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = { raw: text.slice(0, 200) }
  }
  return { ok: res.ok, status: res.status, body }
}

function looksLikeWrongPlan(r) {
  const msg = JSON.stringify(r.body || '').toLowerCase()
  return !r.ok && (r.status === 400 || r.status === 401 || r.status === 403) && /demo|pro api|api key|10011|10010/.test(msg)
}

// path is a CoinGecko API v3 path, e.g. "/simple/price?ids=usd-coin&vs_currencies=usd"
// or an on-chain one, e.g. "/onchain/networks/solana/trending_pools".
export async function cg(path) {
  const k = key()
  if (k) {
    const order = coingeckoMode() === 'demo' ? ['demo', 'pro'] : ['pro', 'demo']
    let last
    for (const plan of order) {
      const base = plan === 'pro' ? PRO : DEMO
      const header = plan === 'pro' ? { 'x-cg-pro-api-key': k } : { 'x-cg-demo-api-key': k }
      const r = await getJson(base + path, header)
      if (r.ok) {
        detectedPlan = plan
        return r.body
      }
      last = r
      if (!looksLikeWrongPlan(r)) break
    }
    throw new Error(`CoinGecko ${last.status}: ${JSON.stringify(last.body).slice(0, 160)}`)
  }
  // Keyless fallback.
  const url = path.startsWith('/onchain/') ? GT + path.slice('/onchain'.length) : PUBLIC + path
  const r = await getJson(url, {})
  if (!r.ok) throw new Error(`CoinGecko public ${r.status}: ${JSON.stringify(r.body).slice(0, 160)}`)
  return r.body
}

// Small in-memory cache per serverless instance; the CDN cache headers do the rest.
const cache = new Map()
export async function cached(key, ttlMs, fn) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value
  try {
    const value = await fn()
    if (value?.degraded) {
      // Upstream errors cut this answer short. Try again in about a minute, and until then
      // keep the earlier answer if it had more tokens.
      const retryAt = Date.now() - ttlMs + 60_000
      const fresh = hit && Date.now() - Date.parse(hit.value?.updatedAt ?? 0) < 30 * 60_000
      // Size of an answer: tokens that passed (candidates) or events (prediction list).
      const size = (v) => v?.passed?.length ?? v?.events?.length ?? 0
      if (fresh && size(hit.value) > size(value)) {
        cache.set(key, { at: retryAt, value: hit.value })
        return hit.value
      }
      cache.set(key, { at: retryAt, value })
      return value
    }
    cache.set(key, { at: Date.now(), value })
    return value
  } catch (e) {
    // Serve the last good answer rather than an error when CoinGecko hiccups.
    if (hit) return hit.value
    throw e
  }
}

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let i = 0
  async function worker() {
    while (i < items.length) {
      const idx = i++
      try {
        out[idx] = await fn(items[idx], idx)
      } catch (e) {
        out[idx] = { error: String(e && e.message ? e.message : e) }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
