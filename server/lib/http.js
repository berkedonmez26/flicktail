// Tiny helpers shared by the API routes: CORS, caching headers, JSON replies and the RPC address.

const PUBLIC_RPC = 'https://api.mainnet-beta.solana.com'

// The Solana RPC that /api/rpc forwards to: SOLANA_RPC_URL when it is a valid https address
// without a user name or password, otherwise the public mainnet RPC.
export function rpcUpstream() {
  const raw = (process.env.SOLANA_RPC_URL || '').trim()
  if (raw) {
    try {
      const u = new URL(raw)
      if (u.protocol === 'https:' && !u.username && !u.password) return { url: u.href, invalid: false }
    } catch {}
  }
  return { url: PUBLIC_RPC, invalid: Boolean(raw) }
}

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return true
  }
  return false
}

export function sendJson(res, status, body, cacheSeconds = 0) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  if (cacheSeconds > 0 && status === 200) {
    res.setHeader('Cache-Control', `public, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}`)
  } else {
    res.setHeader('Cache-Control', 'no-store')
  }
  res.end(JSON.stringify(body))
}

export function queryOf(req) {
  if (req.query) return req.query
  const url = new URL(req.url, 'http://localhost')
  return Object.fromEntries(url.searchParams.entries())
}

export async function bodyOf(req) {
  if (req.body !== undefined && req.body !== null) {
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body
  }
  const chunks = []
  for await (const c of req) chunks.push(c)
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : null
}
