// GET /api/candidates
// Small Solana tokens that pass today's CoinGecko checks, with the numbers behind each check.
import { cached } from '../lib/coingecko.js'
import { buildCandidates } from '../lib/candidates.js'
import { cors, sendJson } from '../lib/http.js'

// Give up on a slow scan well before Vercel's 60 s limit, so cached() can serve the last
// good list instead of the request ending in a 504.
function withDeadline(promise, ms) {
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('scan timed out')), ms)
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

export default async function handler(req, res) {
  if (cors(req, res)) return
  try {
    const data = await cached('candidates', 10 * 60 * 1000, () => withDeadline(buildCandidates(), 56_000))
    sendJson(res, 200, data, data.degraded ? 60 : 600)
  } catch (e) {
    sendJson(res, 502, { error: String(e.message || e) })
  }
}
