import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PropsWithChildren } from 'react'
import { MobileWalletProvider } from '@wallet-ui/react-native-web3js'
import { rpcUrl } from '@/lib/api'

// Wallets show this on their approval screens; some refuse to sign for an app without a website.
const identity = { name: 'Flicktail', uri: 'https://house-money-server.vercel.app', icon: 'favicon.ico' }
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } } })

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <MobileWalletProvider chain="solana:mainnet" endpoint={rpcUrl()} identity={identity}>
        {children}
      </MobileWalletProvider>
    </QueryClientProvider>
  )
}
