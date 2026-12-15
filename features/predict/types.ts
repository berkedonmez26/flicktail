// Contract for prediction-market bets (Polymarket markets through Jupiter's prediction API).
// Shared by the server listing (/api/predict), lib/predict.ts, useHouse and the Predict screen.

// One thing you can bet on: a side of a market ("Yes" / "No", a team, "Up" / "Down").
export type PredictOption = {
  marketId: string // e.g. "POLY-1534920"
  isYes: boolean // which side of that market this button buys
  label: string // what the button says, e.g. "Yes", "Barcelona", "Up", "46,000 · Yes"
  priceUsd: number // what one contract costs now, 0..1 (also the implied chance)
}

// An event, with up to 3 options, as curated by the server.
export type PredictEvent = {
  eventId: string
  title: string
  imageUrl: string | null
  category: string // crypto, sports, culture, economics, ...
  closeTime: number // ms since epoch, earliest close among the shown options' markets
  volumeUsd: number // whole US dollars
  rules: string | null // rulesPrimary of the first market, may be long
  options: PredictOption[]
}

// GET {SERVER}/api/predict
export type PredictList = {
  updatedAt: string
  country: string | null // ISO country of the caller's IP (from Vercel), null if unknown; information only
  tradingActive: boolean // Jupiter's /trading-status (true when it could not be read)
  stale?: boolean // the server could not refresh the odds for over 10 minutes
  minUsd: number // 5
  events: PredictEvent[]
}

// A position read live from Jupiter (GET /positions?ownerPubkey=).
export type PredictPosition = {
  pubkey: string
  marketId: string
  isYes: boolean
  contracts: number
  costUsd: number
  valueUsd: number | null // null once the market has closed
  pnlUsd: number | null
  payoutUsd: number | null // what it pays if it wins
  claimable: boolean
  claimed: boolean
  state: 'open' | 'awaiting' | 'won' | 'lost' | 'claimed' | 'cancelled'
  title: string // market title
  eventTitle: string
  imageUrl: string | null
  closeTime: number | null // ms
}

export type OrderStatus = 'pending' | 'created' | 'partiallyfilled' | 'filled' | 'failed'

// What useHouse() exposes as `h.predict`. Every money action asks the wallet and throws an
// Error with a plain-English message on failure; one money action runs at a time (h.pending).
export type Predict = {
  list: { data?: PredictList; isLoading: boolean; error: Error | null; refetch: () => void }
  positions: { data?: PredictPosition[]; isLoading: boolean; error: Error | null; refetch: () => void }
  allowed: boolean // false only while the odds are loading, failed to load, or are stale
  blockedReason: string | null // why not, in plain English
  minUsd: number // 5
  // Bet `usd` (>= minUsd, <= h.numbers.spendableUsd) on one option. Two wallet approvals:
  // savings -> USDC, then the order. onStage reports progress for the status line.
  placeBet: (
    option: PredictOption,
    event: PredictEvent,
    usd: number,
    onStage?: (stage: 'swap' | 'order' | 'filling') => void,
  ) => Promise<{ orderPubkey: string; status: OrderStatus; signature: string }>
  // USDC that left savings for a bet whose order was never placed (rejected or failed).
  strandedUsd: number
  // Puts it back into savings as house money. Bets whose order may still land are checked first
  // and skipped; `skipped` says how many are still being checked.
  returnStranded: () => Promise<{ signature: string | null; skipped: number }>
  // arrivedUsd: what reached the wallet within about a minute (0 if Jupiter fills it later).
  claim: (p: PredictPosition) => Promise<{ signature: string; arrivedUsd: number }>
  sell: (p: PredictPosition) => Promise<{ signature: string; arrivedUsd: number; filled: boolean }>
  // Payouts and sale proceeds the app saw arrive in the wallet (USDC or JupUSD).
  unsavedUsd: number
  saveWinnings: () => Promise<{ signature: string }> // into savings; they become protected
  // JupUSD in the wallet. Payouts that arrive later (auto-claims, refunds) often come as JupUSD;
  // later USDC payouts can be saved with Add savings on the Savings tab.
  jupUsdInWallet: number
  saveJupUsd: () => Promise<{ signature: string }> // all JupUSD into savings, as protected money
}
