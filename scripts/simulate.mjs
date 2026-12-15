// Dry-runs Flicktail's four transactions on Solana mainnet without sending anything.
// It builds each swap exactly as the app does (Jupiter quote + swap) for a given wallet
// address, then asks an RPC node to simulate it with signature checks off.
//
//   node scripts/simulate.mjs <wallet address> [card token mint]
//   node scripts/simulate.mjs --find            finds a public wallet holding jlUSDC to test with
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const SAVINGS = '9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const JUP = 'https://lite-api.jup.ag'
const RPCS = [process.env.SOLANA_RPC_URL, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'].filter(Boolean)

async function rpc(method, params) {
  let last
  for (const url of RPCS) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
      const body = await res.json()
      if (body.error) throw new Error(JSON.stringify(body.error).slice(0, 200))
      return body.result
    } catch (e) {
      last = e
    }
  }
  throw last
}

async function findHolder() {
  const accounts = await rpc('getProgramAccounts', [
    'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
    { encoding: 'jsonParsed', filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: SAVINGS } }] },
  ])
  const holders = accounts
    .map((a) => a.account.data.parsed.info)
    .filter((i) => Number(i.tokenAmount.uiAmount) > 20 && Number(i.tokenAmount.uiAmount) < 5000)
  for (const h of holders.slice(0, 25)) {
    const owner = await rpc('getAccountInfo', [h.owner, { encoding: 'base64' }])
    if (owner?.value?.owner === '11111111111111111111111111111111') return h.owner
  }
  throw new Error('no ordinary wallet found')
}

async function quote(input, output, amount) {
  const r = await fetch(`${JUP}/swap/v1/quote?inputMint=${input}&outputMint=${output}&amount=${amount}&slippageBps=100&restrictIntermediateTokens=true`)
  const q = await r.json()
  if (!q.outAmount) throw new Error('no route: ' + JSON.stringify(q).slice(0, 160))
  return q
}

async function swapTx(q, owner) {
  const r = await fetch(`${JUP}/swap/v1/swap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: q,
      userPublicKey: owner,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 300000, priorityLevel: 'high' } },
    }),
  })
  return r.json()
}

async function dryRun(label, input, output, amount, owner) {
  try {
    const q = await quote(input, output, amount)
    const s = await swapTx(q, owner)
    const sim = await rpc('simulateTransaction', [s.swapTransaction, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'processed' }])
    const route = q.routePlan.map((r) => r.swapInfo.label).join(' → ')
    const ok = !sim.value.err
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: in ${q.inAmount} → out ${q.outAmount} via ${route}; compute ${sim.value.unitsConsumed}${ok ? '' : '; error ' + JSON.stringify(sim.value.err)}`)
    if (!ok) console.log('      ' + (sim.value.logs || []).slice(-3).join('\n      '))
    return ok
  } catch (e) {
    console.log(`FAIL  ${label}: ${e.message}`)
    return false
  }
}

const arg = process.argv[2]
const owner = !arg || arg === '--find' ? await findHolder() : arg
const mint = process.argv[3] || BONK
console.log(`Wallet ${owner.slice(0, 4)}…${owner.slice(-4)} (simulation only, nothing is sent)\n`)
const lend = (await (await fetch(`${JUP}/lend/v1/earn/tokens`)).json()).find((t) => t.address === SAVINGS)
const perShare = Number(lend.convertToAssets) / 1e6
const shares = (usd) => String(Math.floor((usd * 1e6) / perShare))
const results = [
  await dryRun('Add $1 to savings (USDC → jlUSDC)', USDC, SAVINGS, '1000000', owner),
  await dryRun('Buy a $0.50 card (jlUSDC → token)', SAVINGS, mint, shares(0.5), owner),
  await dryRun('Withdraw $1 (jlUSDC → USDC)', SAVINGS, USDC, shares(1), owner),
]
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`)
