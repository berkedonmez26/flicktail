// Prediction markets for Flicktail: a short, curated list of Polymarket events read from
// Jupiter's prediction API (beta).
// The server only lists markets. Orders are built on the phone, so Jupiter applies its own
// country rules to the user's own IP.
import { cached } from './coingecko.js'

export const JUP_PREDICT = 'https://api.jup.ag/prediction/v1'
export const MIN_USD = 5

function header(req, name) {
  const h = req?.headers || {}
  const v = typeof h.get === 'function' ? h.get(name) : h[name]
  return String(Array.isArray(v) ? v[0] : v ?? '').trim()
}

// ISO country of the caller's IP as Vercel reports it, or null when unknown.
export function countryOf(req) {
  const v = header(req, 'x-vercel-ip-country').toUpperCase()
  return /^[A-Z]{2}$/.test(v) && v !== 'XX' ? v : null
}


// ---- Curation ---------------------------------------------------------------------------

const MIN = 60_000
const DAY = 24 * 60 * MIN
const PRICE_MIN = 80_000 // micro-USD, $0.08
const PRICE_MAX = 920_000 // $0.92
const MAX_SPREAD = 30_000 // $0.03
const MIN_VOLUME = 1000 // whole USD
const MAX_OPTIONS = 3
const MAX_EVENTS = 10
const PER_CATEGORY = 4 // soft cap, so one category does not fill the list
const LONG_CATEGORIES = new Set(['culture', 'economics']) // may close up to 30 days out
const EXCLUDED_CATEGORIES = new Set(['politics', 'mentions'])

// Tragedy and violence. A prefix match, so it also catches "strikes", "killed", "attacks".
const GRIM = /\b(die|dies|died|death|dead|kill|war|invasion|invade|strike|missile|nuclear|attack|bomb|shoot|hostage|terror|assassin|earthquake|hurricane|flood|wildfire|pandemic|outbreak|famine|genocide|ceasefire|airspace|coup|arrest|prison|sentence|indict|pregnan|divorce|baby|babies|cancer|overdose|suicide|marri|engag|wedding|dating|breakup|break up|split up|cheat|affair|guilty|convict|trial|lawsuit|sued|jail|rehab|scandal|abuse|assault)/i
// Harmless words the prefix match would catch: teams, a Fed chair, a cup, a studio, game stats.
const HARMLESS = /\b(san diego|diego|warriors?|warsh|warner|coupe|shootouts?|strikeouts?|deadpool)\b/gi
const isGrim = (text) => GRIM.test(String(text ?? '').replace(HARMLESS, ' '))

const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const num = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? n : NaN
}

// Prices come in micro-USD (410000 = $0.41). A value in (0, 1] is taken as dollars, in case
// the beta API switches units.
function micro(v) {
  const n = num(v)
  if (!(n > 0)) return 0
  return n <= 1 ? Math.round(n * 1e6) : Math.round(n)
}

// Unix seconds (markets), ms, or an ISO string (event metadata) to ms.
function toMs(v) {
  if (v == null || v === '') return null
  const n = num(v)
  if (Number.isFinite(n)) return n > 0 ? (n > 1e12 ? n : n * 1000) : null
  const t = Date.parse(String(v))
  return Number.isFinite(t) ? t : null
}

function imageOf(v) {
  const s = str(v)
  return /^https?:\/\//i.test(s) ? s.replace(/ /g, '%20') : null
}

// 5 or 15 for Up/Down rounds, 0 otherwise.
function roundMinutes(ev) {
  const tags = (Array.isArray(ev.tags) ? ev.tags : []).map((t) => String(t).toLowerCase())
  const slug = str(ev.metadata?.slug).toLowerCase()
  if (tags.includes('5m') || /(^|-)5m(-|$)/.test(slug)) return 5
  if (tags.includes('15m') || /(^|-)15m(-|$)/.test(slug)) return 15
  return 0
}

function optionsOf(m) {
  if (Array.isArray(m.marketOptions) && m.marketOptions.length) {
    return m.marketOptions
      .filter((o) => o && typeof o.buyYes === 'boolean')
      .map((o) => ({ label: str(o.label) || (o.buyYes ? 'Yes' : 'No'), buyYes: o.buyYes }))
  }
  // No marketOptions: a plain Yes/No market, or one market per outcome (team, Up/Down).
  const outcomes = Array.isArray(m.outcomes) ? m.outcomes.map((x) => String(x).toLowerCase()) : []
  if (!m.isTeamMarket && outcomes[0] === 'yes' && outcomes[1] === 'no') {
    return [
      { label: 'Yes', buyYes: true },
      { label: 'No', buyYes: false },
    ]
  }
  const label = str(m.title)
  return label ? [{ label, buyYes: true }] : []
}

// Merge the feeds into one list of events; the same event can come from several feeds.
export function mergeFeeds(feeds) {
  const byId = new Map()
  for (const feed of feeds) {
    for (const ev of Array.isArray(feed?.events) ? feed.events : []) {
      if (!ev || typeof ev !== 'object') continue
      const id = str(ev.eventId) || str(ev.metadata?.eventId)
      if (!id) continue
      const markets = Array.isArray(ev.markets) ? ev.markets.filter((m) => m && typeof m === 'object') : []
      const prev = byId.get(id)
      if (!prev) {
        byId.set(id, { ...ev, eventId: id, category: str(ev.category) || feed.category || '', markets })
        continue
      }
      const seen = new Set(prev.markets.map((m) => str(m.marketId)))
      for (const m of markets) if (!seen.has(str(m.marketId))) prev.markets.push(m)
    }
  }
  return [...byId.values()]
}

// One raw Jupiter event -> a PredictEvent with up to 3 options, or null if it does not qualify.
// `rank` (volume24hr) is returned alongside for sorting.
export function curateEvent(ev, now = Date.now()) {
  if (!ev || typeof ev !== 'object' || ev.isActive === false) return null
  const eventId = str(ev.eventId) || str(ev.metadata?.eventId)
  const title = str(ev.metadata?.title) || str(ev.title)
  if (!eventId || !title) return null
  const category = str(ev.category).toLowerCase() || 'other'
  if (EXCLUDED_CATEGORIES.has(category)) return null
  if (isGrim(title) || isGrim(ev.metadata?.subtitle)) return null
  const eventClose = toMs(ev.metadata?.closeTime ?? ev.closeTime)
  if (eventClose != null && eventClose <= now) return null
  const round = roundMinutes(ev)
  if (round === 5) return null

  const minClose = now + (round === 15 ? 10 : 15) * MIN
  const maxClose = now + (LONG_CATEGORIES.has(category) ? 30 : 7) * DAY
  const markets = Array.isArray(ev.markets) ? ev.markets : []

  const eligible = []
  markets.forEach((m, index) => {
    if (!m || typeof m !== 'object') return
    const marketId = str(m.marketId)
    if (!marketId) return
    if (str(m.provider).toLowerCase() !== 'polymarket') return
    if (str(m.status).toLowerCase() !== 'open' || (m.result != null && m.result !== '')) return
    const closeTime = toMs(m.closeTime)
    if (closeTime == null || closeTime <= minClose || closeTime >= maxClose) return
    const p = m.pricing && typeof m.pricing === 'object' ? m.pricing : {}
    const volume = num(p.volume)
    if (!(volume >= MIN_VOLUME)) return
    if (isGrim(m.title)) return
    const opts = []
    for (const o of optionsOf(m)) {
      const buy = micro(o.buyYes ? p.buyYesPriceUsd : p.buyNoPriceUsd)
      const sell = micro(o.buyYes ? p.sellYesPriceUsd : p.sellNoPriceUsd)
      if (buy < PRICE_MIN || buy > PRICE_MAX || !(sell > 0) || buy - sell > MAX_SPREAD) continue
      opts.push({ marketId, isYes: o.buyYes, label: o.label, buy })
    }
    if (!opts.length) return
    opts.sort((a, b) => Number(b.isYes) - Number(a.isYes)) // Yes side first
    const main = m.sportsMarketType == null || m.sportsMarketType === 'moneyline' ? 0 : 1
    eligible.push({ m, index, closeTime, volume, main, opts })
  })
  if (!eligible.length) return null
  // Sports: only the moneyline (who wins) when it qualifies; props, spreads and totals otherwise.
  const pool = eligible.some((e) => e.main === 0) ? eligible.filter((e) => e.main === 0) : eligible
  pool.sort((a, b) => b.volume - a.volume || a.index - b.index)

  // One option from each of the top markets first, then the other side of those markets.
  const chosen = []
  pool.forEach((e, mi) => {
    if (chosen.length < MAX_OPTIONS) chosen.push({ e, o: e.opts[0], mi, oi: 0 })
  })
  pool.forEach((e, mi) => {
    e.opts.slice(1).forEach((o, k) => {
      if (chosen.length < MAX_OPTIONS) chosen.push({ e, o, mi, oi: k + 1 })
    })
  })
  chosen.sort((a, b) => a.mi - b.mi || a.oi - b.oi)

  const multi = markets.length > 1
  const options = chosen.map(({ e, o }) => {
    const marketTitle = str(e.m.title)
    const label = multi && marketTitle && /^(yes|no)$/i.test(o.label) ? `${marketTitle} · ${o.label}` : o.label
    return { marketId: o.marketId, isYes: o.isYes, label, priceUsd: o.buy / 1e6 }
  })
  const first = chosen[0].e.m
  const evVolume = num(ev.volumeUsd) / 1e6
  const volumeUsd = Math.round(evVolume > 0 ? evVolume : Math.max(...eligible.map((e) => e.volume)))
  const v24 = num(ev.volume24hr)
  const event = {
    eventId,
    title,
    imageUrl: imageOf(ev.metadata?.imageUrl) || imageOf(ev.imageUrl) || imageOf(first.imageUrl),
    category,
    closeTime: Math.min(...chosen.map((c) => c.e.closeTime)),
    volumeUsd,
    rules: str(first.rulesPrimary) || null,
    options,
  }
  return { event, rank: Number.isFinite(v24) ? v24 : num(ev.volumeUsd) || 0 }
}

const MONTH = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b/g
const seriesKey = (title) => title.toLowerCase().replace(MONTH, '').replace(/\d+/g, '').replace(/\s+/g, ' ').trim()

// Pick about 10 events by 24-hour volume: at least one sports and one crypto event when there
// are any, and no more than 4 from one category unless there is nothing else to show.
export function curateEvents(rawEvents, now = Date.now(), max = MAX_EVENTS) {
  const all = []
  for (const ev of rawEvents) {
    try {
      const c = curateEvent(ev, now)
      if (c) all.push(c)
    } catch {
      // A malformed event is skipped, never the whole list.
    }
  }
  all.sort((a, b) => b.rank - a.rank)
  // Recurring series ("Bitcoin above ___ on December 16?", "... December 17?", back-to-back
  // Up/Down rounds): keep only the busiest one.
  const seen = new Set()
  for (let i = 0; i < all.length; i++) {
    const key = seriesKey(all[i].event.title)
    if (seen.has(key)) all.splice(i--, 1)
    else seen.add(key)
  }
  const picked = new Set()
  const count = {}
  const take = (c) => {
    picked.add(c)
    count[c.event.category] = (count[c.event.category] || 0) + 1
  }
  for (const cat of ['sports', 'crypto']) {
    const c = all.find((x) => x.event.category === cat)
    if (c && picked.size < max) take(c)
  }
  for (const c of all) {
    if (picked.size >= max) break
    if (!picked.has(c) && (count[c.event.category] || 0) < PER_CATEGORY) take(c)
  }
  for (const c of all) {
    if (picked.size >= max) break
    if (!picked.has(c)) take(c)
  }
  return all.filter((c) => picked.has(c)).map((c) => c.event)
}

// ---- Fetching ---------------------------------------------------------------------------

export const FEEDS = [
  { category: 'sports', path: '/events?filter=trending&category=sports&includeMarkets=true&start=0&end=20' },
  { category: 'crypto', path: '/events?filter=trending&category=crypto&includeMarkets=true&start=0&end=20' },
  { category: 'crypto', path: '/events?filter=live&category=crypto&includeMarkets=true&start=0&end=10' },
  { category: 'culture', path: '/events?filter=trending&category=culture&includeMarkets=true&start=0&end=20' },
  { category: 'economics', path: '/events?filter=trending&category=economics&includeMarkets=true&start=0&end=20' },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const apiKey = () => (process.env.JUP_API_KEY || '').trim()

async function jupGet(path, fetchImpl) {
  const headers = { accept: 'application/json' }
  if (apiKey()) headers['x-api-key'] = apiKey()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetchImpl(JUP_PREDICT + path, { headers, signal: ctrl.signal })
    const text = await res.text()
    if (!res.ok) {
      const err = new Error(`Jupiter ${res.status} on ${path.split('?')[0]}: ${text.slice(0, 120)}`)
      err.status = res.status
      throw err
    }
    return JSON.parse(text)
  } catch (e) {
    if (ctrl.signal.aborted) throw new Error(`Jupiter did not answer ${path.split('?')[0]} within 8 s`)
    throw e
  } finally {
    clearTimeout(timer)
  }
}

const eventsIn = (body) => (Array.isArray(body?.data) ? body.data : Array.isArray(body?.events) ? body.events : Array.isArray(body) ? body : [])

let lastTradingActive = null

// Fetch the feeds one after another (keyless calls are limited to 0.5 per second) and curate.
// Throws only when every event feed failed; a partial list comes back with degraded: true so
// cached() tries again in about a minute.
export async function buildPredictMarkets({ fetchImpl = fetch, gapMs, budgetMs = 30_000, now } = {}) {
  const gap = gapMs ?? (apiKey() ? 1100 : 2200)
  const t0 = Date.now()
  let lastStart = 0
  let lastEnd = 0
  const paced = async (path) => {
    const wait = Math.max(lastStart + gap, lastEnd + Math.min(500, gap)) - Date.now()
    if (lastStart && wait > 0) await sleep(wait)
    lastStart = Date.now()
    try {
      return await jupGet(path, fetchImpl)
    } finally {
      lastEnd = Date.now()
    }
  }
  const get = async (path) => {
    try {
      return await paced(path)
    } catch (e) {
      if (e.status !== 429 || Date.now() - t0 > budgetMs) throw e
      await sleep(gap) // rate limited: back off once more, then try again
      return paced(path)
    }
  }

  const errors = []
  let tradingActive = null
  try {
    const s = await get('/trading-status')
    const v = s?.trading_active ?? s?.tradingActive
    if (typeof v === 'boolean') tradingActive = v
    else errors.push('trading-status: no trading_active field')
  } catch (e) {
    errors.push(`trading-status: ${e.message}`)
  }

  const feeds = []
  for (const feed of FEEDS) {
    if (Date.now() - t0 > budgetMs) {
      errors.push(`${feed.path}: skipped, out of time`)
      continue
    }
    try {
      feeds.push({ category: feed.category, events: eventsIn(await get(feed.path)) })
    } catch (e) {
      errors.push(`${feed.path.split('&includeMarkets')[0]}: ${e.message}`)
    }
  }
  if (!feeds.length) throw new Error(`Jupiter prediction API did not answer: ${errors[0] || 'no feeds'}`)

  if (tradingActive !== null) lastTradingActive = tradingActive
  const at = now ?? Date.now()
  return {
    updatedAt: new Date(at).toISOString(),
    // Unknown counts as open: Jupiter refuses the order itself if trading is paused.
    tradingActive: tradingActive ?? lastTradingActive ?? true,
    events: curateEvents(mergeFeeds(feeds), at),
    degraded: errors.length > 0,
    errors,
  }
}

// The curated list, cached for 120 s per server instance. Concurrent cold requests share one
// fetch, and an upstream error serves the last good list (cached() does that).
let inflight = null
export function getPredictMarkets() {
  return cached('predict', 120_000, () => {
    inflight ??= buildPredictMarkets().finally(() => {
      inflight = null
    })
    return inflight
  })
}

// The full GET /api/predict answer for this caller.
export async function predictListFor(req) {
  const country = countryOf(req)
  const m = await getPredictMarkets()
  // A list served from cache can be a few minutes old: drop events about to close.
  const soon = Date.now() + 5 * MIN
  return {
    updatedAt: m.updatedAt,
    country,
    tradingActive: m.tradingActive,
    // The last good list is served when Jupiter is down; past 10 minutes the odds are too old to bet on.
    stale: Date.now() - Date.parse(m.updatedAt) > 10 * MIN,
    minUsd: MIN_USD,
    events: m.events.filter((e) => e.closeTime > soon),
  }
}
