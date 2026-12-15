// Picks the three tokens on a card. The seed comes from the wallet's signature over
// "this week's card", so the same wallet sees the same card all week, and nobody
// (including us) can choose which tokens a wallet gets.

export function seedFromBytes(bytes: Uint8Array): number {
  // FNV-1a, 32 bit
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// `round` lets a wallet play more than one card in a week: each round is a new draw.
export function pickThree<T extends { mint: string }>(items: T[], seed: number, round = 0): T[] {
  const sorted = [...items].sort((a, b) => (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0))
  const rand = mulberry32((seed ^ Math.imul(round + 1, 0x9e3779b9)) >>> 0)
  for (let i = sorted.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[sorted[i], sorted[j]] = [sorted[j], sorted[i]]
  }
  return sorted.slice(0, 3)
}

export function cardMessage(address: string, week: string): string {
  return `Flicktail\nReveal my card for ${week}\nWallet: ${address}\nSigning is free and moves no funds.`
}
