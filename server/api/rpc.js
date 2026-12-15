// POST /api/rpc
// Forwards the few read calls the app makes to a Solana RPC. Set SOLANA_RPC_URL to use a
// keyed provider; the key then stays on the server like the CoinGecko key.
import { bodyOf, cors, rpcUpstream, sendJson } from '../lib/http.js'

const ALLOWED = new Set([
  'getSignatureStatuses',
  'getLatestBlockhash',
  'getBalance',
  'getAccountInfo',
  'getMultipleAccounts',
  'getTokenAccountsByOwner',
  'getTokenAccountBalance',
  'getGenesisHash',
  'getVersion',
  'getSlot',
  'getBlockHeight',
  'getFeeForMessage',
  'getMinimumBalanceForRentExemption',
  'isBlockhashValid',
  'getEpochInfo',
  'sendTransaction',
  'simulateTransaction',
])

export default async function handler(req, res) {
  if (cors(req, res)) return
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST a JSON-RPC request' })
  let body
  try {
    body = await bodyOf(req)
  } catch {
    return sendJson(res, 400, { error: 'invalid JSON' })
  }
  const calls = Array.isArray(body) ? body : [body]
  if (calls.length === 0 || calls.length > 10 || calls.some((c) => !c || !ALLOWED.has(c.method))) {
    return sendJson(res, 400, { error: 'method not allowed' })
  }
  try {
    const upstream = await fetch(rpcUpstream().url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
    const text = await upstream.text()
    res.statusCode = upstream.status
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(text)
  } catch (e) {
    // Never echo the error: it can contain the RPC address, and with it the provider's key.
    console.error('rpc upstream failed:', e?.cause?.code || e?.name || 'error')
    sendJson(res, 502, { error: 'RPC upstream unavailable' })
  }
}
