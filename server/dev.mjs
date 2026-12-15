// Local stand-in for Vercel: serves /api/* handlers and the files in public/.
// Usage: node dev.mjs   (reads COINGECKO_API_KEY and the other settings from server/.env
// or the environment; a variable already set in the environment wins)
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

// Load server/.env (KEY=value lines, # comments) if it exists, whichever folder you start from.
try {
  for (const line of readFileSync(join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_]\w*)\s*=\s*(.*)$/)
    if (!m || process.env[m[1]] !== undefined) continue
    const quoted = m[2].trim().match(/^(['"])(.*)\1$/)
    const value = quoted ? quoted[2] : m[2].replace(/(^|\s)#.*$/, '').trim()
    if (value) process.env[m[1]] = value
  }
} catch {}

const port = Number(process.env.PORT || 8787)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' }

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`)
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/[^a-z-]/g, '')
      try {
        const mod = await import(pathToFileURL(join(root, 'api', `${name}.js`)).href)
        req.query = Object.fromEntries(url.searchParams.entries())
        await mod.default(req, res)
      } catch (e) {
        res.statusCode = 404
        res.end(JSON.stringify({ error: String(e.message || e) }))
      }
      return
    }
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '') || 'index.html'
    for (const candidate of [rel, join(rel, 'index.html'), 'index.html']) {
      try {
        const file = await readFile(join(root, 'public', candidate))
        res.setHeader('Content-Type', types[extname(candidate)] || 'application/octet-stream')
        res.end(file)
        return
      } catch {}
    }
    res.statusCode = 404
    res.end('not found')
  })
  .listen(port, () => console.log(`house-money server on http://localhost:${port}`))
