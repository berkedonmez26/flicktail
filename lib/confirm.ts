import { fetchWithTimeout } from './jupiter'
// Waits for a transaction to land by polling getSignatureStatuses (no websockets needed).
export type Landing = 'confirmed' | 'failed' | 'timeout'

export async function waitForSignature(rpc: string, signature: string, timeoutMs = 75_000): Promise<Landing> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetchWithTimeout(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getSignatureStatuses', params: [[signature]] }),
      })
      const body = await res.json()
      const status = body?.result?.value?.[0]
      if (status?.err) return 'failed'
      if (status && (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized')) return 'confirmed'
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 1500))
  }
  return 'timeout'
}

// One look at a signature, searching history: did it land, fail, or is it unknown so far?
export async function signatureStatus(rpc: string, signature: string): Promise<'confirmed' | 'failed' | 'unknown'> {
  try {
    const res = await fetchWithTimeout(rpc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getSignatureStatuses',
        params: [[signature], { searchTransactionHistory: true }],
      }),
    })
    const status = (await res.json())?.result?.value?.[0]
    if (!status) return 'unknown'
    if (status.err) return 'failed'
    return status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized' ? 'confirmed' : 'unknown'
  } catch {
    return 'unknown'
  }
}

export const explorerTx = (sig: string) => `https://solscan.io/tx/${sig}`
export const explorerToken = (mint: string) => `https://www.geckoterminal.com/solana/tokens/${mint}`
