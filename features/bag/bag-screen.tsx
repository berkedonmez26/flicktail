import { Image } from 'expo-image'
import { useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import {
  Body,
  Busy,
  Button,
  C,
  Card,
  F,
  H1,
  H2,
  Icon,
  isWeb,
  Label,
  liveStatus,
  Muted,
  Pill,
  Row,
  Status,
  StatusLine,
  useAction,
} from '@/components/ui'
import { useHouseContext } from '@/features/house/house-context'
import { ConnectCard } from '@/features/savings/savings-screen'
import { explorerToken, explorerTx } from '@/lib/confirm'
import { amount, fixed, price, usd } from '@/lib/format'
import { cardsSpentUsd, heldRaw, Ledger, openCards, SaleRecord } from '@/lib/ledger'

const BAG = require('@/assets/images/brand/bag.png')

type Holding = { mint: string; symbol: string; image?: string | null; spentUsd: number; cards: number; decimals: number }
type Into = 'savings' | 'usdc'
// Starts a sale and remembers which position it was for, so its status can show in that card.
type Run = (mint: string, into: Into, working: string, fn: () => Promise<Status | void>) => void

// What the cards bought and the wallet still holds (tokens held before are not counted).
function heldNow(h: ReturnType<typeof useHouseContext>, ledger: Ledger, hold: Holding): number {
  const bought = Number(heldRaw(ledger, hold.mint)) / 10 ** hold.decimals
  return Math.min(h.balances.data?.[hold.mint]?.uiAmount ?? 0, bought)
}

// "+$0.06" or "−$0.02".
function signed(n: number): string {
  return `${n > 0 ? '+' : ''}${usd(n, { tiny: true })}`
}

// Gain or loss colour; a change that rounds to $0.00 is not shown as a loss.
function gainColor(n: number): string {
  return n > -0.000005 ? C.gain : C.loss
}

// The bag's value in the cream card. Shrinks so a long amount stays on one line beside the art.
function Worth({ text }: { text: string }) {
  const size = text.length <= 8 ? 40 : text.length <= 10 ? 34 : 28
  return (
    <Text
      style={[st.worth, { fontSize: size, lineHeight: Math.round(size * 1.15) }]}
      {...(isWeb ? {} : { numberOfLines: 1, adjustsFontSizeToFit: true })}
    >
      {text}
    </Text>
  )
}

// "24%" (the sign is already on the dollar amount next to it).
function pctOf(gain: number, paid: number): string | null {
  if (!(paid > 0)) return null
  const p = Math.abs((gain / paid) * 100)
  return `${fixed(p, p < 10 ? 1 : 0)}%`
}

function TokenImage({ uri, symbol, size }: { uri?: string | null; symbol: string; size: number }) {
  const round = { width: size, height: size, borderRadius: size / 2, backgroundColor: C.cream }
  if (uri) return <Image source={{ uri }} style={round} contentFit="cover" accessibilityIgnoresInvertColors />
  return (
    <View style={[round, { alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ fontFamily: F.bold, fontSize: Math.round(size * 0.4), color: C.goldInk }}>{symbol.slice(0, 1)}</Text>
    </View>
  )
}

function SumRow({ label, value }: { label: string; value: number }) {
  return (
    <Row style={st.sumRow}>
      <Text style={st.sumLabel}>{label}</Text>
      <Text style={st.sumValue}>{usd(value, { tiny: true })}</Text>
    </Row>
  )
}

function HoldingRow({ hold, busy, run, status }: { hold: Holding; busy: boolean; run: Run; status: Status }) {
  const h = useHouseContext()
  const bal = h.ledger ? heldNow(h, h.ledger, hold) : 0
  const p = h.prices.data?.prices?.[hold.mint]
  const value = p?.usd != null ? bal * p.usd : null
  const gain = value != null ? value - hold.spentUsd : null
  const share = gain != null ? pctOf(gain, hold.spentUsd) : null
  return (
    <Card style={{ padding: 18 }}>
      <Row style={{ gap: 8 }}>
        <TokenImage uri={hold.image} symbol={hold.symbol} size={46} />
        <View style={{ flex: 1 }}>
          <Text style={st.name} numberOfLines={2}>
            {amount(bal)} {hold.symbol}
          </Text>
          <Muted>Paid {usd(hold.spentUsd, { tiny: true })}</Muted>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={st.value}>{usd(value, { tiny: true })}</Text>
          {gain != null ? (
            <Text style={[st.gain, { color: gainColor(gain) }]}>
              {signed(gain)}
              {share ? ` (${share})` : ''}
            </Text>
          ) : null}
        </View>
      </Row>
      <Row style={st.priceRow}>
        <Text style={st.priceText}>
          CoinGecko price{'   '}
          <Text style={st.priceValue}>
            {price(p?.usd)} per {hold.symbol}
          </Text>
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${hold.symbol} chart`}
          onPress={() => void Linking.openURL(explorerToken(hold.mint))}
          style={({ pressed }) => [st.chart, pressed ? { opacity: 0.6 } : null]}
        >
          <Text style={st.chartText}>Chart</Text>
          <Icon name="open-in-new" size={14} color={C.safe} />
        </Pressable>
      </Row>
      <View style={st.divider} />
      {bal > 0 ? (
        <View style={{ gap: 12 }}>
          <Button
            title="Lock into savings"
            icon="lock-outline"
            disabled={busy}
            onPress={() =>
              run(hold.mint, 'savings', 'Approve the sale in your wallet…', async () => {
                const r = await h.sell(hold.mint, 'savings')
                // Savings shares (6 decimals) times their value, as the ledger records the sale.
                const proceeds = (Number(r.quote.outAmount) / 1e6) * h.assetsPerShare
                return { tone: 'ok', text: `${usd(proceeds, { tiny: true })} locked into savings`, url: explorerTx(r.signature) }
              })
            }
          />
          <Button
            title="Sell to USDC"
            kind="ghost"
            disabled={busy}
            onPress={() =>
              run(hold.mint, 'usdc', 'Approve the sale in your wallet…', async () => {
                const r = await h.sell(hold.mint, 'usdc')
                const out = Number(r.quote.outAmount) / 1e6
                return {
                  tone: 'ok',
                  text: `Sold ${hold.symbol} for ${usd(out, { tiny: true })} in USDC, now in your wallet`,
                  url: explorerTx(r.signature),
                }
              })
            }
          />
        </View>
      ) : (
        <Muted>No longer in this wallet.</Muted>
      )}
      <StatusLine status={status} />
    </Card>
  )
}

function SoldRow({ sale, ledger }: { sale: SaleRecord; ledger: Ledger }) {
  // The cards this sale closed (afterSale stamps them with the sale's time).
  const closed = ledger.cards.filter((c) => c.mint === sale.mint && c.soldAt === sale.at)
  const tokens = closed.reduce((s, c) => s + c.tokenAmount, 0)
  const paid = closed.reduce((s, c) => s + c.spentUsd, 0)
  const gain = closed.length > 0 ? sale.proceedsUsd - paid : null
  const image = (closed.find((c) => c.image) ?? ledger.cards.find((c) => c.mint === sale.mint && c.image))?.image
  const title = closed.length > 0 ? `${amount(tokens)} ${sale.symbol}` : sale.symbol
  const where = sale.into === 'savings' ? 'Locked into savings' : 'Sold to USDC'
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}, ${where}, ${usd(sale.proceedsUsd, { tiny: true })}. View on Solscan`}
      onPress={() => void Linking.openURL(explorerTx(sale.signature))}
      style={({ pressed }) => [st.soldRow, pressed ? { opacity: 0.6 } : null]}
    >
      <TokenImage uri={image} symbol={sale.symbol} size={38} />
      <View style={{ flex: 1 }}>
        <Text style={st.soldName} numberOfLines={1}>
          {title}
        </Text>
        <Muted>{where}</Muted>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={st.soldValue}>{usd(sale.proceedsUsd, { tiny: true })}</Text>
        {gain != null ? <Text style={[st.soldGain, { color: gainColor(gain) }]}>{signed(gain)}</Text> : null}
      </View>
    </Pressable>
  )
}

// goTo is optional: the "Go to this week's card" and "View savings" buttons show only when the
// parent passes a way to switch tabs.
export function BagScreen({ goTo }: { goTo?: (tab: 'card' | 'savings') => void } = {}) {
  const h = useHouseContext()
  // One action state for the whole bag: a sold row disappears, but its result line stays.
  const { busy, status, act } = useAction()
  const [last, setLast] = useState<{ mint: string; into: Into } | null>(null)
  if (!h.owner) return <ConnectCard />
  if (!h.ledger) {
    return (
      <View style={{ gap: 12 }}>
        <H1>Your bag</H1>
        <Card>
          <Busy label="Loading your bag…" />
        </Card>
      </View>
    )
  }
  const ledger = h.ledger
  const cards = ledger.cards
  const byMint = new Map<string, Holding>()
  for (const c of openCards(ledger)) {
    const prev = byMint.get(c.mint)
    byMint.set(c.mint, {
      mint: c.mint,
      symbol: c.symbol,
      image: c.image,
      decimals: c.decimals,
      spentUsd: (prev?.spentUsd ?? 0) + c.spentUsd,
      cards: (prev?.cards ?? 0) + 1,
    })
  }
  const holdings = [...byMint.values()]
  const worth = holdings.reduce((s, x) => {
    const bal = heldNow(h, ledger, x)
    const p = h.prices.data?.prices?.[x.mint]?.usd
    return s + (p != null ? bal * p : 0)
  }, 0)
  const sales = [...(ledger.sales ?? [])].reverse()
  const spent = cardsSpentUsd(ledger)
  const fromAdvance = cards.reduce((s, c) => s + c.fromAdvanceUsd, 0)
  const actionBusy = busy || h.pending !== null

  const run: Run = (mint, into, working, fn) => {
    if (busy) return
    setLast({ mint, into })
    void act(working, fn)
  }
  // The status shows in the card it belongs to while that position is open, else at the top.
  const live = liveStatus(status, h.pending)
  const inCard = last != null && holdings.some((x) => x.mint === last.mint)
  const locked = !inCard && status?.tone === 'ok' && last?.into === 'savings'

  return (
    <View style={{ gap: 16 }}>
      <H1>Your bag</H1>
      {!inCard ? <StatusLine status={live} /> : null}
      <Card tone="gold" style={{ padding: 18 }}>
        <Row style={{ alignItems: 'flex-start', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Row style={{ gap: 8, flexWrap: 'wrap' }}>
              <Label style={st.onCream}>Bag worth now</Label>
              {holdings.length > 0 ? <Pill tone="gold">At risk</Pill> : null}
            </Row>
            <Worth text={usd(worth, { tiny: true })} />
          </View>
          <Image source={BAG} style={st.bagArt} contentFit="contain" accessibilityIgnoresInvertColors />
        </Row>
        <View style={{ gap: 5, marginTop: 12 }}>
          <SumRow label="Paid with house money" value={spent} />
          <SumRow label="Taken from savings via advance" value={fromAdvance} />
          <SumRow label="Locked back into savings" value={ledger.lockedInUsd} />
        </View>
      </Card>
      {locked && goTo ? <Button title="View savings" onPress={() => goTo('savings')} /> : null}
      {holdings.length === 0 ? (
        <Card style={st.empty}>
          <Icon name="shopping-outline" size={40} color={C.ink} />
          <H2 style={{ textAlign: 'center', marginTop: 8 }}>Your bag is empty</H2>
          <Body style={{ textAlign: 'center', color: C.muted }}>Tokens you choose on your weekly card will appear here.</Body>
          {goTo ? (
            <Button kind="ghost" title="Go to this week’s card" onPress={() => goTo('card')} style={{ alignSelf: 'stretch', marginTop: 10 }} />
          ) : null}
        </Card>
      ) : (
        holdings.map((x) => (
          <HoldingRow key={x.mint} hold={x} busy={actionBusy} run={run} status={inCard && last?.mint === x.mint ? live : null} />
        ))
      )}
      <View style={{ gap: 12 }}>
        <H2>Sold</H2>
        {sales.length === 0 ? (
          <Muted>No sales yet</Muted>
        ) : (
          <View>
            {sales.map((x) => (
              <SoldRow key={x.signature} sale={x} ledger={ledger} />
            ))}
          </View>
        )}
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  onCream: { fontFamily: F.bold, fontSize: 16, color: C.goldInk },
  worth: { fontFamily: F.bold, color: C.goldInk, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  bagArt: { width: 96, height: 79, marginTop: -16, marginRight: -8 },
  sumRow: { justifyContent: 'space-between', gap: 12 },
  sumLabel: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: C.goldInk, flexShrink: 1 },
  sumValue: { fontFamily: F.bold, fontSize: 15, lineHeight: 21, color: C.goldInk, fontVariant: ['tabular-nums'] },
  name: { fontFamily: F.bold, fontSize: 19, lineHeight: 24, color: C.ink, fontVariant: ['tabular-nums'] },
  value: { fontFamily: F.bold, fontSize: 19, lineHeight: 24, color: C.ink, fontVariant: ['tabular-nums'] },
  gain: { fontFamily: F.bold, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  priceRow: { marginTop: 6, minHeight: 48, gap: 8 },
  priceText: { flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.muted },
  priceValue: { fontFamily: F.body, color: C.ink, fontVariant: ['tabular-nums'] },
  chart: { minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  chartText: { fontFamily: F.semi, fontSize: 14, color: C.safe },
  divider: { height: 1, backgroundColor: C.stroke, marginBottom: 14 },
  empty: { alignItems: 'center', paddingVertical: 28, paddingHorizontal: 20, gap: 6 },
  soldRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, paddingVertical: 8 },
  soldName: { fontFamily: F.bold, fontSize: 16, lineHeight: 21, color: C.ink, fontVariant: ['tabular-nums'] },
  soldValue: { fontFamily: F.bold, fontSize: 16, lineHeight: 21, color: C.ink, fontVariant: ['tabular-nums'] },
  soldGain: { fontFamily: F.semi, fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
})
