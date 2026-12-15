// GET /api/config
// Settings the app reads at start, so they can change without a new Android build.
import { RULES } from '../lib/candidates.js'
import { cors, sendJson } from '../lib/http.js'

export default function handler(req, res) {
  if (cors(req, res)) return
  sendJson(
    res,
    200,
    {
      advanceWeeks: Number(process.env.ADVANCE_WEEKS || 26),
      cardMinUsd: Number(process.env.CARD_MIN_USD || 0.05),
      cardMaxUsd: Number(process.env.CARD_MAX_USD || 25),
      slippageBps: Number(process.env.SLIPPAGE_BPS || 100),
      rules: RULES,
    },
    300,
  )
}
