// Web build: the wallet injected by Phantom, Solflare or Backpack (extension or in-app browser).
import { useContext } from 'react'
import { WebWalletContext } from './web-wallet-provider'
import type { AppWallet } from './types'

export function useAppWallet(): AppWallet {
  const w = useContext(WebWalletContext)
  if (!w) throw new Error('WebWalletProvider is missing')
  return w
}
