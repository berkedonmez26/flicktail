// GET /api/health
import { coingeckoMode } from '../lib/coingecko.js'
import { cors, rpcUpstream, sendJson } from '../lib/http.js'

export default function handler(req, res) {
  if (cors(req, res)) return
  const upstream = rpcUpstream()
  const rpc = upstream.invalid ? 'invalid SOLANA_RPC_URL (using public RPC)' : new URL(upstream.url).host
  sendJson(res, 200, {
    ok: true,
    service: 'house-money',
    coingecko: coingeckoMode(),
    coingeckoKey: Boolean((process.env.COINGECKO_API_KEY || '').trim()),
    rpc,
    time: new Date().toISOString(),
  })
}
