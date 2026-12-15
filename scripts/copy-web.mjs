// Copies the web build (dist/) into server/public/ so Vercel serves the app next to the API.
// Vercel does not serve files under a folder named node_modules, so the fonts and icons that
// Expo exports to assets/node_modules/ move to assets/vendor/ and the bundles are pointed there.
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const out = fileURLToPath(new URL('../server/public/', import.meta.url))
if (existsSync(out)) rmSync(out, { recursive: true, force: true })
cpSync(fileURLToPath(new URL('../dist/', import.meta.url)), out, { recursive: true })

const from = join(out, 'assets', 'node_modules')
if (existsSync(from)) {
  renameSync(from, join(out, 'assets', 'vendor'))
  let changed = 0
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.(js|html|css|json)$/.test(name)) {
        const s = readFileSync(p, 'utf8')
        if (s.includes('/assets/node_modules/')) {
          writeFileSync(p, s.split('/assets/node_modules/').join('/assets/vendor/'))
          changed++
        }
      }
    }
  }
  walk(out)
  console.log(`moved assets/node_modules to assets/vendor (${changed} files updated)`)
}
console.log('web build copied to server/public')
