import type { VersionedTransaction } from '@solana/web3.js'

export type AppWallet = {
  address: string | null
  kind: 'mobile' | 'web'
  readOnly?: boolean
  connect: () => Promise<string>
  disconnect: () => Promise<void>
  signMessage: (message: Uint8Array) => Promise<Uint8Array>
  signAndSend: (tx: VersionedTransaction) => Promise<string>
}
