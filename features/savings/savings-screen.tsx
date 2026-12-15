import { Image } from 'expo-image'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useHouseContext } from '@/features/house/house-context'
import {
  AmountSheet,
  B,
  Body,
  Busy,
  Button,
  C,
  Card,
  F,
  H2,
  Headline,
  Icon,
  isWeb,
  liveStatus,
  Muted,
  Notice,
  Row,
  Sheet,
  StatusLine,
  useAction,
} from '@/components/ui'
import { explorerTx } from '@/lib/confirm'
import { dateIn, floorCents, usd } from '@/lib/format'

const HERO = require('@/assets/images/brand/hero.png')
const VAULT = require('@/assets/images/brand/vault.png')
const COINS = require('@/assets/images/brand/coins.png')

// Off track of the Advance switch (a decorative tint between stroke and muted, as in the design).
const SWITCH_OFF = '#C9D6CC'

// The design's pill switch: white thumb inside a gold (on) or grey (off) track. It only draws the
// state; the row around it handles the press.
function Toggle({ on, disabled }: { on: boolean; disabled: boolean }) {
  return (
    <View style={[s.track, { backgroundColor: on ? C.gold : SWITCH_OFF }, disabled ? { opacity: 0.5 } : null]}>
      <View style={[s.thumb, on ? { alignSelf: 'flex-end' } : null]} />
    </View>
  )
}

// Shown balances get smaller as they get longer, so they stay clear of the illustration.
// `base` is the size for short amounts; longer ones shrink in proportion to it.
function Amount({ text, color, base = 40 }: { text: string; color: string; base?: number }) {
  const size = text.length <= 9 ? base : text.length <= 11 ? Math.round(base * 0.85) : Math.round(base * 0.7)
  return (
    <Text
      style={[s.amount, { fontSize: size, lineHeight: Math.round(size * 1.15), color }]}
      {...(isWeb ? {} : { numberOfLines: 1, adjustsFontSizeToFit: true })}
    >
      {text}
    </Text>
  )
}

// The connect hero. Other tabs pass `compact` to show it as a card without the illustration.
export function ConnectCard({ compact = false }: { compact?: boolean }) {
  const h = useHouseContext()
  const { busy, status, act } = useAction()
  const body = (
    <>
      <Headline style={compact ? s.headlineCompact : null}>
        Your savings stay whole.{' '}
        <Text style={[s.headlineGold, compact ? s.headlineCompact : null]}>Only the interest gambles.</Text>
      </Headline>
      <Text style={s.explainer}>
        Save USDC with Jupiter Lend. Each week, scratch a card and use your interest to try one of three Solana tokens. Lock any
        winnings back into savings.
      </Text>
      <Muted style={{ marginTop: 20, fontSize: 13, lineHeight: 18 }}>Advance is off by default. Turning it on can spend savings. USDC and lending carry risk.</Muted>
      <Button
        title={busy ? 'Opening your wallet…' : 'Connect wallet'}
        icon="wallet-outline"
        disabled={busy}
        style={{ marginTop: 22 }}
        onPress={() =>
          act('Opening your wallet…', async () => {
            await h.wallet.connect()
            return null
          })
        }
      />
      <StatusLine status={status} />
      <Muted style={s.connectHint}>
        {h.wallet.kind === 'mobile'
          ? 'Opens your wallet on this phone'
          : 'Open this page inside Phantom or Solflare on your phone, or use a wallet extension.'}
      </Muted>
    </>
  )
  if (compact) return <Card>{body}</Card>
  return (
    <View>
      <Image source={HERO} style={s.hero} contentFit="contain" accessibilityIgnoresInvertColors />
      <View style={{ marginTop: 20 }}>{body}</View>
    </View>
  )
}

export function SavingsScreen() {
  const h = useHouseContext()
  const [sheet, setSheet] = useState<'add' | 'withdraw' | 'advance' | null>(null)
  const { busy, status, act } = useAction()
  const n = h.numbers
  // One money transaction at a time, even if it was started on another tab.
  const locked = busy || h.pending !== null

  if (!h.owner) return <ConnectCard />
  if (h.loading || !n)
    return (
      <View style={s.loading}>
        <Busy label="Reading your savings from Jupiter…" />
      </View>
    )

  const lend = h.lend.data
  const earned = n.earnedUsd
  const owed = n.shortfallUsd > 0.000001
  const advanceOn = !!h.ledger?.advanceOn
  return (
    <View style={{ gap: 12 }}>
      <Card tone="forest" style={s.moneyCard}>
        <Image source={VAULT} style={s.vault} contentFit="contain" accessibilityIgnoresInvertColors />
        <View style={s.besideArt}>
          <Row style={{ gap: 8 }}>
            <Icon name="shield-check-outline" size={22} color={C.surface} />
            <Text style={[s.cardLabel, { color: C.surface }]}>Savings</Text>
          </Row>
          <Amount text={usd(h.savingsUsd)} color={C.surface} />
          <Text style={s.onForest}>You put in {usd(n.principalUsd)}</Text>
        </View>
        {lend ? (
          <>
            <View style={s.divider} />
            <Row style={{ gap: 12, alignItems: 'flex-start' }}>
              <Icon name="trending-up" size={24} color="#9CEAC2" />
              <View style={{ flex: 1 }}>
                <Text style={s.onForestBody}>
                  Earning <Text style={s.bold}>{lend.apyPct.toFixed(2)}% a year</Text> in Jupiter Lend
                </Text>
                <Text style={s.onForestBody}>
                  About <Text style={s.bold}>{usd(n.weeklyInterestUsd, { tiny: true })} a week</Text>
                </Text>
              </View>
            </Row>
          </>
        ) : null}
      </Card>

      <Card tone="gold" style={s.moneyCard}>
        <Image source={COINS} style={s.coins} contentFit="contain" accessibilityIgnoresInvertColors />
        <View style={s.besideArt}>
          <Row style={{ gap: 8 }}>
            <Icon name="circle-multiple-outline" size={22} color={C.goldInk} />
            <Text style={[s.cardLabel, { color: C.goldInk }]}>House money</Text>
          </Row>
          <Amount text={usd(earned, { tiny: true })} color={earned < -0.000005 ? C.loss : C.goldInk} base={32} />
          <Text style={s.onCream}>
            {!owed
              ? 'Interest earned so far'
              : Number.isFinite(n.daysToRepay)
                ? `Repaid by interest around ${dateIn(n.daysToRepay)}`
                : 'Not being repaid: no interest is coming in right now'}
          </Text>
        </View>
      </Card>

      <Row style={{ gap: 10 }}>
        <Button title="Add savings" icon="plus" onPress={() => setSheet('add')} disabled={locked} style={{ flex: 1.1 }} />
        <Button
          title="Withdraw"
          icon="arrow-top-right"
          kind="ghost"
          onPress={() => setSheet('withdraw')}
          disabled={locked || h.savingsUsd <= 0}
          style={{ flex: 1 }}
        />
      </Row>
      <StatusLine status={liveStatus(status, h.pending)} />

      <Card>
        {/* The whole title row is the switch, so the touch target is 48 dp high on phone and web. */}
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Advance"
          accessibilityState={{ checked: advanceOn, disabled: h.pending !== null }}
          disabled={h.pending !== null}
          onPress={() => {
            // Turning it on goes through the review sheet; turning it off is immediate.
            if (!advanceOn) setSheet('advance')
            else void h.setAdvance(false)
          }}
          style={({ pressed }) => [s.advanceHead, pressed ? { opacity: 0.8 } : null]}
        >
          <H2>Advance</H2>
          <Toggle on={advanceOn} disabled={h.pending !== null} />
        </Pressable>
        <Body style={{ marginTop: 6 }}>
          Play up to {h.advanceWeeks} weeks of future interest now (up to <B>{usd(n.advanceCapUsd)}</B>).{' '}
          <B>It’s your own savings spent early.</B>
        </Body>
      </Card>

      <View style={{ gap: 2 }}>
        <Muted style={s.center}>
          Wallet <B>{floorCents(h.walletUsdc).toFixed(2)} USDC</B> · {h.walletSol.toFixed(4)} SOL for fees
        </Muted>
        {h.walletSol < 0.003 ? <Muted style={[s.center, { color: C.loss }]}>Add a little SOL to pay network fees.</Muted> : null}
      </View>

      <AmountSheet
        visible={sheet === 'add'}
        title="Add savings"
        note="USDC moves from your wallet into Jupiter Lend."
        max={h.walletUsdc}
        maxLabel={`Available ${usd(floorCents(h.walletUsdc))} USDC`}
        presets={[5, 20, 50]}
        allowAll
        disabled={locked}
        confirmLabel={() => 'Continue'}
        onCancel={() => setSheet(null)}
        onConfirm={(v) => {
          setSheet(null)
          void act('Approve the deposit in your wallet…', async () => {
            const r = await h.deposit(v === 'all' ? Math.floor(h.walletUsdc * 1e6) / 1e6 : v)
            return { tone: 'ok', text: r.landing === 'confirmed' ? 'Added to savings.' : 'Sent; still confirming.', url: explorerTx(r.signature) }
          })
        }}
      />
      <AmountSheet
        visible={sheet === 'withdraw'}
        title="Withdraw"
        note="USDC returns to your connected wallet."
        max={h.savingsUsd}
        maxLabel={`Available ${usd(floorCents(h.savingsUsd))} USDC`}
        presets={[5, 20, 50]}
        allowAll
        disabled={locked}
        confirmLabel={() => 'Continue'}
        onCancel={() => setSheet(null)}
        onConfirm={(v) => {
          setSheet(null)
          void act('Approve the withdrawal in your wallet…', async () => {
            const r = await h.withdraw(v)
            return { tone: 'ok', text: r.landing === 'confirmed' ? 'Withdrawn to your wallet.' : 'Sent; still confirming.', url: explorerTx(r.signature) }
          })
        }}
      />

      <Sheet visible={sheet === 'advance'} title="Use Advance?" onClose={() => setSheet(null)}>
        <Notice tone="red" style={{ marginTop: 4 }}>
          <Body style={{ color: '#753D18' }}>
            Advance spends your own savings before you earn the interest. If a token falls or a prediction loses, you can lose that
            money.
          </Body>
        </Notice>
        <Row style={{ justifyContent: 'space-between', gap: 12, marginTop: 16 }}>
          <Body style={{ flex: 1, fontSize: 16, lineHeight: 22 }}>Up to {h.advanceWeeks} weeks of interest</Body>
          <Text style={s.sheetAmount}>{usd(n.advanceCapUsd)}</Text>
        </Row>
        <Muted style={{ marginTop: 12 }}>
          Switching it on moves no money. Each purchase uses available interest first. Future interest fills the gap, and the repayment
          date can change.
        </Muted>
        <Button
          kind="gold"
          title={h.pending !== null ? 'Wait for the transaction to confirm' : 'Turn on Advance'}
          disabled={h.pending !== null}
          style={{ marginTop: 20 }}
          onPress={() => {
            setSheet(null)
            void h.setAdvance(true)
          }}
        />
        <Button kind="ghost" title="Keep it off" style={{ marginTop: 10 }} onPress={() => setSheet(null)} />
      </Sheet>
    </View>
  )
}

const s = StyleSheet.create({
  hero: { width: 290, maxWidth: '100%', aspectRatio: 851 / 742, alignSelf: 'center', marginTop: 30 },
  headlineGold: { fontFamily: F.display, color: C.gold },
  headlineCompact: { fontSize: 28, lineHeight: 32, letterSpacing: -0.6 },
  explainer: { fontFamily: F.body, fontSize: 16, lineHeight: 24, color: C.muted, marginTop: 16 },
  connectHint: { marginTop: 12, textAlign: 'center' },
  loading: { paddingVertical: 32, alignItems: 'center' },
  moneyCard: { padding: 18, overflow: 'hidden' },
  besideArt: { paddingRight: 96 },
  vault: { position: 'absolute', top: 22, right: 8, width: 100, height: 92 },
  coins: { position: 'absolute', top: 20, right: 14, width: 92, height: 73 },
  cardLabel: { fontFamily: F.bold, fontSize: 17, lineHeight: 22 },
  amount: { fontFamily: F.bold, letterSpacing: -1, fontVariant: ['tabular-nums'], marginTop: 8 },
  bold: { fontFamily: F.bold },
  onForest: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: 'rgba(255,255,255,0.86)', fontVariant: ['tabular-nums'] },
  onForestBody: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: C.surface },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.22)', marginTop: 16, marginBottom: 14 },
  onCream: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: C.goldInk, marginTop: 2 },
  center: { textAlign: 'center' },
  advanceHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 48,
    marginVertical: -6,
  },
  track: { width: 46, height: 28, borderRadius: 14, padding: 3, justifyContent: 'center' },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: C.surface,
    boxShadow: '0px 1px 2px rgba(16, 47, 41, 0.25)',
  },
  sheetAmount: { fontFamily: F.bold, fontSize: 18, lineHeight: 24, color: C.ink, fontVariant: ['tabular-nums'] },
})
