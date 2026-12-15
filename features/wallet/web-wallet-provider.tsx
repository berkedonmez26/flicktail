import bs58 from 'bs58'
import { createContext, PropsWithChildren, useCallback, useEffect, useMemo, useState } from 'react'
import type { VersionedTransaction } from '@solana/web3.js'
import { Buffer } from 'buffer'
import { rpcUrl } from '@/lib/api'
import type { AppWallet } from './types'

type Injected = {
  publicKey?: { toString(): string } | null
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: { toString(): string } } | void>
  disconnect?: () => Promise<void>
  signMessage?: (m: Uint8Array, display?: string) => Promise<{ signature: Uint8Array } | Uint8Array>
  signAndSendTransaction?: (tx: VersionedTransaction) => Promise<{ signature: string } | string>
  signTransaction?: (tx: VersionedTransaction) => Promise<VersionedTransaction>
}

function injected(): Injected | null {
  if (typeof window === 'undefined') return null
  const w = window as any
  return w.phantom?.solana ?? (w.solflare?.isSolflare ? w.solflare : null) ?? w.backpack?.solana ?? w.solana ?? null
}

export const WebWalletContext = createContext<AppWallet | null>(null)

// Read-only preview: /?watch=<address> shows any wallet's savings without connecting.
function watchAddress(): string | null {
  if (typeof window === 'undefined') return null
  const a = new URLSearchParams(window.location.search).get('watch')
  return a && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) ? a : null
}

export function WebWalletProvider({ children }: PropsWithChildren) {
  const [address, setAddress] = useState<string | null>(null)

  useEffect(() => {
    const p = injected()
    if (!p) return
    p.connect({ onlyIfTrusted: true })
      .then((r) => {
        const pk = (r && r.publicKey) || p.publicKey
        if (pk) setAddress(pk.toString())
      })
      .catch(() => {})
  }, [])

  const connect = useCallback(async () => {
    const p = injected()
    if (!p) throw new Error('No Solana wallet found. Open this page inside Phantom or Solflare, or install a wallet extension.')
    const r = await p.connect()
    const pk = (r && r.publicKey) || p.publicKey
    if (!pk) throw new Error('The wallet did not share an address')
    setAddress(pk.toString())
    return pk.toString()
  }, [])

  const disconnect = useCallback(async () => {
    await injected()?.disconnect?.().catch(() => {})
    setAddress(null)
  }, [])

  const signMessage = useCallback(async (message: Uint8Array) => {
    const p = injected()
    if (!p?.signMessage) throw new Error('This wallet cannot sign messages')
    const r = await p.signMessage(message, 'utf8')
    return r instanceof Uint8Array ? r : new Uint8Array(r.signature)
  }, [])

  const signAndSend = useCallback(async (tx: VersionedTransaction) => {
    const p = injected()
    if (!p) throw new Error('Wallet not connected')
    if (p.signAndSendTransaction) {
      const r = await p.signAndSendTransaction(tx)
      return typeof r === 'string' ? r : r.signature
    }
    if (!p.signTransaction) throw new Error('This wallet cannot sign transactions')
    const signed = await p.signTransaction(tx)
    // The signature is fixed once signed. Even if the RPC is slow to answer, the transaction may
    // land, so return the signature and let confirmation decide.
    const signature = bs58.encode(signed.signatures[0])
    const res = await fetch(rpcUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'sendTransaction',
        params: [Buffer.from(signed.serialize()).toString('base64'), { encoding: 'base64', maxRetries: 3 }],
      }),
    })
    const body = await res.json().catch(() => ({}))
    if (body.error && !/already been processed/i.test(String(body.error.message))) {
      throw new Error(body.error.message || 'Sending failed')
    }
    return signature
  }, [])

  const watched = useMemo(() => watchAddress(), [])
  const value = useMemo<AppWallet>(() => {
    if (watched) {
      const readOnly = async () => {
        throw new Error('Watch mode is read-only. Open the app without ?watch= and connect a wallet to do this.')
      }
      return {
        address: watched,
        kind: 'web',
        readOnly: true,
        connect: async () => watched,
        disconnect: async () => {
          window.location.search = ''
        },
        // In watch mode the card is previewed from the address and week instead of a signature.
        signMessage: async (m: Uint8Array) => m,
        signAndSend: readOnly,
      }
    }
    return { address, kind: 'web', connect, disconnect, signMessage, signAndSend }
  }, [watched, address, connect, disconnect, signMessage, signAndSend])
  return <WebWalletContext.Provider value={value}>{children}</WebWalletContext.Provider>
}
