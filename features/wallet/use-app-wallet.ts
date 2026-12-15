// Android: Mobile Wallet Adapter through the official template's wallet library.
import { useMemo } from 'react'
import bs58 from 'bs58'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import type { VersionedTransaction } from '@solana/web3.js'
import type { AppWallet } from './types'

function toBase58(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Uint8Array) return bs58.encode(value)
  const v = value as { toBase58?: () => string; signature?: unknown }
  if (v?.toBase58) return v.toBase58()
  if (v?.signature) return toBase58(v.signature)
  return String(value)
}

export function useAppWallet(): AppWallet {
  const w = useMobileWallet()
  const address = w.account ? toBase58(w.account.address ?? w.account.publicKey) : null
  return useMemo<AppWallet>(
    () => ({
      address,
      kind: 'mobile',
      connect: async () => {
        const account = await w.connect()
        return toBase58((account as any)?.address ?? (account as any)?.publicKey)
      },
      disconnect: () => w.disconnect(),
      signMessage: async (message: Uint8Array) => {
        const signed = (await w.signMessages(message)) as Uint8Array
        // Mobile Wallet Adapter returns the message with the 64-byte signature appended.
        return signed.length > 64 ? signed.slice(signed.length - 64) : signed
      },
      signAndSend: async (tx: VersionedTransaction) => {
        const slot = await w.connection.getSlot('confirmed').catch(() => 0)
        const sig = await w.signAndSendTransactions(tx, slot)
        return toBase58(Array.isArray(sig) ? sig[0] : sig)
      },
    }),
    // `w` is memoized by the wallet library and changes when the wallet issues a new auth token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [address, w],
  )
}
