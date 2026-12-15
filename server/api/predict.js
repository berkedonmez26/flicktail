// GET /api/predict
// A short list of Polymarket events to bet on (through Jupiter's prediction API).
// Shape: PredictList in features/predict/types.ts.
import { cors } from '../lib/http.js'
import { predictListFor } from '../lib/predict.js'

function send(res, status, body, cacheControl) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', cacheControl)
  res.end(JSON.stringify(body))
}

export default async function handler(req, res) {
  if (cors(req, res)) return
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS')
    return send(res, 405, { error: 'Use GET.' }, 'no-store')
  }
  try {
    // The same list for everyone, so Vercel's edge can share it and phones skip the slow cold fetch.
    send(res, 200, await predictListFor(req), 'public, max-age=30, s-maxage=60, stale-while-revalidate=300')
  } catch (e) {
    console.error('predict list failed:', e?.message || e)
    send(
      res,
      502,
      { error: 'Could not load prediction markets right now. Try again in a minute.' },
      'no-store',
    )
  }
}
