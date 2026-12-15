import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PropsWithChildren } from 'react'
import { WebWalletProvider } from '@/features/wallet/web-wallet-provider'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } } })

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <WebWalletProvider>{children}</WebWalletProvider>
    </QueryClientProvider>
  )
}
