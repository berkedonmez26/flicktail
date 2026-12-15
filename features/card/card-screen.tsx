import AsyncStorage from '@react-native-async-storage/async-storage'
import { Image } from 'expo-image'
import { ReactNode, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import {
  B,
  Body,
  Button,
  C,
  Card,
  Chip,
  F,
  H1,
  H2,
  Icon,
  IconName,
  liveStatus,
  Muted,
  Notice,
  Row,
  Sheet,
  StatusLine,
  useAction,
} from '@/components/ui'
import { useHouseContext } from '@/features/house/house-context'
import { ConnectCard } from '@/features/savings/savings-screen'
import { Candidate } from '@/lib/api'
import { cardMessage, pickThree, seedFromBytes } from '@/lib/card-pick'
import { explorerToken, explorerTx } from '@/lib/confirm'
import { amount, compactUsd, daysLabel, floorCents, pct, price, usd } from '@/lib/format'
import { cardsThisWeek, fromAdvanceUsd, isoWeek } from '@/lib/ledger'
import { GoldTile, ScratchTile } from './scratch-tile'

const BANNER = require('@/assets/images/brand/ticket-banner.png')
const ENGRAVING = require('@/assets/images/brand/ticket-engraving-bottom.png')
// Amount presets for a card, smallest first (the default is the smallest one that fits).
const PRESETS = [0.1, 0.25, 1, 2, 5, 10]
const CHIP_GAP = 4

const seedKey = (owner: string, week: string) => `house-money:seed:v1:${owner}:${week}`
// v2 stores the scratched tokens' mints (v1 stored tile positions).
const revealKey = (owner: string, week: string, round: number) => `house-money:revealed:v2:${owner}:${week}:${round}`

function checkValue(c: Candidate['checks'][number]): string {
  const v = c.value
  switch (c.id) {
    case 'liquidity':
    case 'volume':
      return compactUsd(Number(v))
    case 'age':
      return `${Math.floor(Number(v))} days`
    case 'holders':
      return `${Number(v).toFixed(1)}%`
    case 'exit':
      return `${Number(v).toFixed(2)}% loss`
    case 'honeypot':
      return v === 'no' || v === false ? 'not a trap' : 'no flag'
    default:
      return v === 'no' ? 'renounced' : String(v)
  }
}

const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const changeColor = (c: Candidate) => (c.change24h == null ? C.muted : c.change24h >= 0 ? C.gain : C.loss)
const checksPassed = (c: Candidate) => `${c.checks.filter((k) => k.pass).length}/${c.checks.length}`

function TokenFace({ c }: { c: Candidate }) {
  return (
    <View style={st.face}>
      {c.image ? (
        <Image source={{ uri: c.image }} style={st.faceImg} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[st.faceImg, { backgroundColor: C.cream }]} />
      )}
      <Text style={st.faceSymbol} numberOfLines={1}>
        {c.symbol}
      </Text>
      <Text style={[st.faceChange, { color: changeColor(c) }]}>{pct(c.change24h)}</Text>
      <View style={st.checksChip}>
        <Icon name="check" size={12} color={C.gain} />
        <Text style={st.checksChipText} numberOfLines={1}>
          {checksPassed(c)} checks
        </Text>
      </View>
    </View>
  )
}

// The Weekly Draw ticket: banner, three tiles, a perforation and a hint line.
function Ticket({ children, hint }: { children: ReactNode; hint: ReactNode }) {
  return (
    <View style={st.ticket}>
      <Image source={ENGRAVING} style={st.engraving} contentFit="fill" accessible={false} pointerEvents="none" />
      <Image source={BANNER} style={st.banner} contentFit="cover" accessible accessibilityLabel="Weekly Draw" />
      <View style={st.tiles}>{children}</View>
      <View style={st.divider}>
        <View style={st.dashes}>
          {Array.from({ length: 60 }).map((_, i) => (
            <View key={i} style={st.dash} />
          ))}
        </View>
        <View style={[st.notch, { left: -9 }]} />
        <View style={[st.notch, { right: -9 }]} />
      </View>
      <View style={st.hint}>{hint}</View>
    </View>
  )
}

function Hint({ icon, children, action }: { icon: IconName; children: ReactNode; action?: ReactNode }) {
  return (
    <>
      <Icon name={icon} size={18} color={C.cream} />
      <Text style={st.hintText}>{children}</Text>
      {action}
    </>
  )
}

function TokenChecks({ c, maxHeight, onChoose }: { c: Candidate; maxHeight: number; onChoose: () => void }) {
  const people = [
    c.holders ? `${amount(c.holders)} holders` : null,
    c.traders24h ? `${amount(c.traders24h)} traders` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <>
      <ScrollView style={{ maxHeight }}>
        <Row style={{ gap: 10, paddingVertical: 6 }}>
          {c.image ? (
            <Image source={{ uri: c.image }} style={st.sheetImg} accessibilityIgnoresInvertColors />
          ) : (
            <View style={[st.sheetImg, { backgroundColor: C.cream }]} />
          )}
          <View style={{ flex: 1 }}>
            <Row style={{ gap: 8, flexWrap: 'wrap' }}>
              <Text style={st.sheetSymbol}>{c.symbol}</Text>
              <Text style={[st.sheetChange, { color: changeColor(c) }]}>{pct(c.change24h)} · 24h</Text>
            </Row>
            <Text style={st.meta} numberOfLines={1}>
              {c.name} · {price(c.priceUsd)} · FDV {compactUsd(c.fdvUsd)}
            </Text>
          </View>
          <Text style={st.sheetPassed}>{checksPassed(c)}</Text>
        </Row>
        <View style={{ marginTop: 4 }}>
          {c.checks.map((k) => (
            <Row key={k.id} style={st.checkRow}>
              <Icon name={k.pass ? 'check' : 'close'} size={16} color={k.pass ? C.gain : C.loss} />
              <Text style={st.checkLabel}>{k.label}</Text>
              <Text style={st.checkValue}>{capitalize(checkValue(k))}</Text>
            </Row>
          ))}
        </View>
        <Row style={{ justifyContent: 'space-between', gap: 8 }}>
          <Muted style={{ flex: 1 }}>
            {people}
            {people ? ' · ' : ''}pool on {c.dex ?? 'a Solana DEX'}
          </Muted>
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(explorerToken(c.mint))}
            style={st.chartLink}
          >
            <Text style={st.chartText}>Chart</Text>
            <Icon name="arrow-top-right" size={16} color={C.muted} />
          </Pressable>
        </Row>
        <Muted>Checks can’t rule out losses. Data by CoinGecko API.</Muted>
      </ScrollView>
      <Button kind="gold" title={`Choose ${c.symbol}`} onPress={onChoose} style={{ marginTop: 14 }} />
    </>
  )
}

export function CardScreen({
  goTo,
  setScrollEnabled,
}: {
  goTo: (tab: 'savings' | 'bag') => void
  setScrollEnabled: (on: boolean) => void
}) {
  const h = useHouseContext()
  const week = isoWeek(new Date())
  const [seed, setSeed] = useState<number | null>(null)
  // Scratched and selected tokens are kept by mint, so a new scan never shows the wrong token.
  const [revealed, setRevealed] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [spend, setSpend] = useState<number | null>(null)
  // The token whose checks sheet is open (kept while the sheet slides away).
  const [checksFor, setChecksFor] = useState<Candidate | null>(null)
  const [checksOpen, setChecksOpen] = useState(false)
  const { width, height } = useWindowDimensions()
  const reveal = useAction()
  const buy = useAction()

  useEffect(() => {
    // A new wallet or week starts unsigned until the stored seed is read.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSeed(null)
    if (!h.owner) return
    void AsyncStorage.getItem(seedKey(h.owner, week)).then((v) => setSeed(v ? Number(v) : null))
  }, [h.owner, week])

  const round = h.ledger ? cardsThisWeek(h.ledger, week).length : 0
  const passed = useMemo(() => h.candidates.data?.passed ?? [], [h.candidates.data])
  const picks = useMemo(() => (seed === null ? [] : pickThree(passed, seed, round)), [passed, seed, round])

  // Scratched tiles stay scratched for the week, even after switching tabs.
  useEffect(() => {
    // A new round, seed or wallet starts with covered tiles and nothing chosen.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRevealed([])
    setSelected(null)
    setSpend(null)
    setChecksOpen(false)
    if (!h.owner || seed === null) return
    void AsyncStorage.getItem(revealKey(h.owner, week, round)).then((v) => {
      if (v) setRevealed((JSON.parse(v) as unknown[]).filter((m): m is string => typeof m === 'string'))
    })
  }, [round, seed, h.owner, week])

  const scan = h.candidates.data
  const n = h.numbers
  const min = h.config.data?.cardMinUsd ?? 0.05
  const maxCard = h.config.data?.cardMaxUsd ?? 25
  const spendable = Math.min(n?.spendableUsd ?? 0, maxCard)
  const sel = picks.find((c) => c.mint === selected) ?? null
  // The same six amounts as before; the ones above what is available show disabled.
  const chips = PRESETS
  const presets = chips.filter((p) => p <= spendable + 1e-9)
  // Six chips in one row only when each stays 48 dp wide (content is at most 560 dp, minus
  // 20 dp screen margins and the card's 16 dp padding and border); otherwise two rows of three.
  const chipRow = Math.min(width, 560) - 40 - 34
  const chipsInOneRow = (chipRow - (chips.length - 1) * CHIP_GAP) / chips.length >= 48
  // Start small: the smallest preset that fits, never the whole amount (which may include the advance).
  const amountToSpend =
    spend ?? (presets.length > 0 ? presets[0] : spendable >= min ? Math.floor(spendable * 100) / 100 : 0)
  // Where the money for this purchase comes from (the same split the purchase records).
  const fromSavings = h.ledger ? fromAdvanceUsd(amountToSpend, h.savingsUsd, h.ledger) : 0
  const fromInterest = Math.max(0, amountToSpend - fromSavings)
  const allRevealed = picks.length > 0 && picks.every((c) => revealed.includes(c.mint))
  const buyStatus = liveStatus(buy.status, h.pending)
  const receiptUrl = buyStatus?.tone === 'ok' ? buyStatus.url : undefined
  // A failed purchase says so first, then the wallet's or network's own detail (display only).
  const buyShown =
    buyStatus?.tone === 'error' && !buyStatus.text.startsWith('Purchase failed')
      ? { ...buyStatus, text: `Purchase failed. ${buyStatus.text}` }
      : buyStatus
  // The buy panel opens with the tiles, so it can say what unlocks the purchase; after a
  // purchase the receipt takes its place until a token of the new card is chosen.
  const showBuy = !!n && (sel !== null || (picks.length > 0 && buyStatus?.tone !== 'ok'))
  const canBuy = showBuy && h.savingsUsd > 0 && spendable >= min

  const revealAll = () =>
    setRevealed((r) => {
      const next = [...r, ...picks.map((c) => c.mint).filter((m) => !r.includes(m))]
      if (h.owner) void AsyncStorage.setItem(revealKey(h.owner, week, round), JSON.stringify(next))
      return next
    })

  const openChecks = (c: Candidate) => {
    setChecksFor(c)
    setChecksOpen(true)
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 6 }}>
        {/* On narrow phones the week drops below the title instead of breaking it. */}
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 10, rowGap: 4 }}>
          <H1>This week’s card</H1>
          <View style={st.weekBadge}>
            <Text style={st.weekText}>{week}</Text>
          </View>
        </Row>
        {scan && passed.length > 0 ? (
          <Muted style={st.lede}>
            <B color={C.safe}>{scan.scanned}</B> trending Solana tokens checked.{'\n'}
            <B color={C.safe}>{passed.length} passed</B> all eight checks.
            {round > 0 ? ` Card ${round + 1} this week.` : ''}
          </Muted>
        ) : null}
      </View>

      {h.candidates.isLoading ? (
        <Card style={st.state}>
          <ActivityIndicator size="large" color={C.safe} />
          <Text style={st.stateTitle}>Checking Solana tokens…</Text>
          <Muted style={st.center}>Running all eight checks.</Muted>
        </Card>
      ) : !scan ? (
        <Card tone="red" style={st.state}>
          <Icon name="alert-circle-outline" size={32} color={C.loss} />
          <Text style={st.stateTitle}>Could not load today’s scan</Text>
          <Muted style={st.center}>{String(h.candidates.error?.message ?? '')}</Muted>
          <Button
            kind="ghost"
            title={h.candidates.isFetching ? 'Checking…' : 'Check again'}
            disabled={h.candidates.isFetching}
            onPress={() => h.candidates.refetch()}
            style={st.stateButton}
          />
        </Card>
      ) : passed.length === 0 ? (
        <Card style={st.state}>
          <Icon name="line-scan" size={36} color={C.ink} />
          <Text style={[st.stateTitle, st.stateTitleLarge]}>No tokens passed today</Text>
          <Muted style={[st.center, st.stateBody]}>
            0 of {scan.scanned} tokens passed all eight checks. Your house money stays available.
          </Muted>
          <Button
            kind="ghost"
            title={h.candidates.isFetching ? 'Checking…' : 'Check again'}
            disabled={h.candidates.isFetching}
            onPress={() => h.candidates.refetch()}
            style={st.stateButton}
          />
        </Card>
      ) : null}

      {!h.owner ? (
        <ConnectCard />
      ) : passed.length === 0 ? null : seed === null ? (
        <>
          <Ticket hint={<Hint icon="lock-outline">Sign to unlock all three tiles</Hint>}>
            <GoldTile />
            <GoldTile />
            <GoldTile />
          </Ticket>
          <Card>
            <Row style={{ justifyContent: 'space-between', gap: 8 }}>
              <Text style={st.cardTitle}>House money</Text>
              <Text style={st.cardAmount}>{n ? usd(n.earnedUsd, { tiny: true }) : '…'}</Text>
            </Row>
            <Button
              kind="gold"
              icon="pencil-outline"
              title={reveal.busy ? 'Waiting for your signature…' : 'Sign to reveal my card'}
              disabled={reveal.busy || passed.length === 0}
              style={{ marginTop: 12 }}
              onPress={() =>
                reveal.act('Approve the message in your wallet…', async () => {
                  const sig = await h.wallet.signMessage(new TextEncoder().encode(cardMessage(h.owner as string, week)))
                  const s = seedFromBytes(sig)
                  await AsyncStorage.setItem(seedKey(h.owner as string, week), String(s))
                  setSeed(s)
                  return null
                })
              }
            />
            <Muted style={[st.center, { marginTop: 10 }]}>Free signature · No money moves</Muted>
            <StatusLine status={reveal.status} />
          </Card>
        </>
      ) : (
        <Ticket
          hint={
            allRevealed ? (
              <Hint icon="gesture-tap">Tap a token for checks · Change over 24h</Hint>
            ) : (
              <Hint
                icon="gesture-tap"
                action={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Reveal all three tiles"
                    onPress={revealAll}
                    style={st.revealAll}
                  >
                    <Text style={st.revealAllText}>Reveal all</Text>
                  </Pressable>
                }
              >
                Rub the gold to reveal ·
              </Hint>
            )
          }
        >
          {picks.map((c, i) => (
            <ScratchTile
              key={c.mint + round}
              label={['A', 'B', 'C'][i]}
              selected={c.mint === selected}
              revealed={revealed.includes(c.mint)}
              onScratching={(active) => setScrollEnabled(!active)}
              onReveal={() => {
                setRevealed((r) => {
                  const next = r.includes(c.mint) ? r : [...r, c.mint]
                  if (h.owner) void AsyncStorage.setItem(revealKey(h.owner, week, round), JSON.stringify(next))
                  return next
                })
                setSelected(c.mint)
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${c.symbol}, ${pct(c.change24h)} in 24 hours. Show the checks`}
                onPress={() => openChecks(c)}
                style={st.facePress}
              >
                <TokenFace c={c} />
              </Pressable>
            </ScratchTile>
          ))}
        </Ticket>
      )}

      {/* Outside the buy panel: a bought card starts a new round and closes the panel. */}
      {buyStatus?.tone === 'ok' ? (
        <Card>
          <Row style={{ gap: 8 }}>
            <Icon name="shield-check-outline" size={24} color={C.gain} />
            <Text style={[st.cardTitle, { color: C.gain, flex: 1 }]}>{buyStatus.text}</Text>
          </Row>
          {receiptUrl ? (
            <Button
              kind="ghost"
              title="View on Solscan ↗"
              onPress={() => Linking.openURL(receiptUrl)}
              style={{ marginTop: 12 }}
            />
          ) : null}
          <Button title="View bag →" onPress={() => goTo('bag')} style={{ marginTop: 12 }} />
        </Card>
      ) : !canBuy ? (
        <StatusLine status={buyShown} />
      ) : null}

      {showBuy && n ? (
        <Card>
          {h.savingsUsd <= 0 ? (
            <>
              <H2>Buy with house money</H2>
              <Body style={{ marginTop: 4 }}>Add savings first. Cards are paid by the interest your savings earn.</Body>
              <Button title="Go to savings" onPress={() => goTo('savings')} style={{ marginTop: 12 }} />
            </>
          ) : spendable < min ? (
            <>
              <H2>Not enough house money yet</H2>
              {n.shortfallUsd > 0.000001 ? (
                <Body style={{ marginTop: 12 }}>
                  Advance in use: savings are {usd(n.shortfallUsd, { tiny: true })} below what you put in. Interest
                  earns it back {daysLabel(n.daysToRepay)}. Available now: {usd(floorCents(spendable))}. A card
                  needs at least {usd(min)}.
                </Body>
              ) : h.ledger?.advanceOn ? (
                <Body style={{ marginTop: 12 }}>
                  You have {usd(floorCents(n.earnedUsd))}, plus up to {usd(n.advanceCapUsd)} from Advance. A card
                  needs at least {usd(min)}. More savings make the advance bigger.
                </Body>
              ) : (
                <Body style={{ marginTop: 12 }}>
                  You have {usd(floorCents(n.earnedUsd))}. Wait for {usd(min)} in interest, or use your savings
                  early with Advance.
                </Body>
              )}
              <Button kind="ghost" title="Review Advance" onPress={() => goTo('savings')} style={{ marginTop: 12 }} />
            </>
          ) : (
            <>
              <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                <H2 style={{ flex: 1 }}>Buy with house money</H2>
                <Icon name="circle-multiple-outline" size={24} color={C.ink} />
              </Row>
              <Muted>
                Available <B color={C.ink}>{usd(floorCents(spendable))}</B> ·{' '}
                {n.advanceRoomUsd > 0 ? 'Includes advance' : 'Interest only'}
              </Muted>
              {buyStatus?.tone === 'error' ? <StatusLine status={buyShown} /> : null}
              <Row style={[st.chips, chipsInOneRow ? null : { flexWrap: 'wrap', gap: 6 }]}>
                {chips.map((p) => (
                  <Chip
                    key={p}
                    label={p < 1 ? `$${p.toFixed(2)}` : `$${p}`}
                    selected={amountToSpend === p}
                    disabled={p > spendable + 1e-9}
                    onPress={() => setSpend(p)}
                    style={chipsInOneRow ? st.chip : st.chipThird}
                  />
                ))}
              </Row>
              {/* The split only matters when savings can be used: the advance is on or part comes from it. */}
              {amountToSpend >= min && (h.ledger?.advanceOn || fromSavings > 0) ? (
                <Notice style={{ marginTop: 12, gap: 2 }}>
                  <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                    <Body style={{ flex: 1 }}>From interest</Body>
                    <Text style={st.num}>{usd(fromInterest, { tiny: true })}</Text>
                  </Row>
                  <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                    <Body style={{ flex: 1 }}>From savings via advance</Body>
                    <Text style={st.num}>{usd(fromSavings, { tiny: true })}</Text>
                  </Row>
                </Notice>
              ) : null}
              <Button
                kind="gold"
                title={
                  h.pending === 'confirming'
                    ? 'Confirming on Solana…'
                    : buy.busy
                      ? 'Waiting for your wallet…'
                      : sel
                        ? `Buy ${usd(amountToSpend)} of ${sel.symbol}`
                        : picks.some((c) => revealed.includes(c.mint))
                          ? 'Tap a token to choose'
                          : 'Scratch a tile to choose'
                }
                disabled={!sel || buy.busy || h.pending !== null || amountToSpend < min}
                style={{ marginTop: 12 }}
                onPress={() => {
                  const c = sel
                  if (!c) return
                  return buy.act('Approve the purchase in your wallet…', async () => {
                    const r = await h.buyCard(c, amountToSpend)
                    return {
                      tone: 'ok',
                      text: `Bought ${amount(Number(r.quote.outAmount) / 10 ** c.decimals)} ${c.symbol}`,
                      url: explorerTx(r.signature),
                    }
                  })
                }}
              />
              {buyStatus?.tone === 'info' ? <StatusLine status={buyStatus} /> : null}
            </>
          )}
        </Card>
      ) : null}

      <Sheet visible={checksOpen} title={`${checksFor?.symbol ?? ''} checks`} onClose={() => setChecksOpen(false)}>
        {checksFor ? (
          <TokenChecks
            c={checksFor}
            maxHeight={height * 0.6}
            onChoose={() => {
              setSelected(checksFor.mint)
              setChecksOpen(false)
            }}
          />
        ) : null}
      </Sheet>
    </View>
  )
}

const st = StyleSheet.create({
  lede: { fontSize: 15, lineHeight: 22 },
  center: { textAlign: 'center' },
  weekBadge: { backgroundColor: '#E4EBE2', borderRadius: 7, paddingHorizontal: 9, paddingVertical: 5 },
  weekText: {
    fontFamily: F.bold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.5,
    color: '#3C5A50',
    fontVariant: ['tabular-nums'],
  },
  state: { alignItems: 'center', gap: 6, paddingVertical: 24 },
  stateTitle: { fontFamily: F.bold, fontSize: 17, lineHeight: 23, color: C.ink, textAlign: 'center', marginTop: 6 },
  stateTitleLarge: { fontSize: 20, lineHeight: 26 },
  stateBody: { fontSize: 15, lineHeight: 21 },
  stateButton: { alignSelf: 'stretch', marginTop: 10 },
  cardTitle: { fontFamily: F.bold, fontSize: 17, lineHeight: 23, color: C.ink },
  cardAmount: { fontFamily: F.bold, fontSize: 17, lineHeight: 23, color: C.ink, fontVariant: ['tabular-nums'] },
  // Ticket body: deep green, a little lighter in the middle like the banner above it.
  ticket: {
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#15493D',
    backgroundImage: 'linear-gradient(90deg, #12453A 0%, #185340 50%, #12453A 100%)',
  },
  banner: { width: '100%', aspectRatio: 1042 / 184 },
  // The kit's engraving along the bottom of the ticket, behind the hint line.
  engraving: { position: 'absolute', left: 0, right: 0, bottom: 0, aspectRatio: 1050 / 220 },
  tiles: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, marginTop: 2 },
  divider: { height: 18, justifyContent: 'center', marginTop: 14 },
  dashes: { flexDirection: 'row', gap: 5, overflow: 'hidden', marginHorizontal: 16 },
  dash: { width: 7, height: 1.5, flexShrink: 0, backgroundColor: 'rgba(255,191,33,0.45)' },
  notch: { position: 'absolute', top: 0, width: 18, height: 18, borderRadius: 9, backgroundColor: C.paper },
  // One line on a 390 dp phone; on narrower ones the text wraps beside its icon.
  hint: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingBottom: 4,
  },
  hintText: { fontFamily: F.bold, fontSize: 13, lineHeight: 18, color: C.cream, flexShrink: 1, textAlign: 'center' },
  revealAll: { minHeight: 48, minWidth: 48, justifyContent: 'center', flexShrink: 0 },
  revealAllText: { fontFamily: F.bold, fontSize: 13, lineHeight: 18, color: C.spark, textDecorationLine: 'underline' },
  facePress: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  face: { alignItems: 'center', gap: 2, maxWidth: '100%' },
  faceImg: { width: 44, height: 44, borderRadius: 22, marginBottom: 4 },
  faceSymbol: { fontFamily: F.bold, fontSize: 15, lineHeight: 20, color: C.ink },
  faceChange: { fontFamily: F.bold, fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] },
  checksChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: C.mint,
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 3,
    marginTop: 4,
    maxWidth: '100%',
  },
  checksChipText: { fontFamily: F.bold, fontSize: 11, lineHeight: 14, color: C.gain, flexShrink: 1 },
  chips: { gap: CHIP_GAP, marginTop: 12 },
  chip: { flex: 1, minWidth: 48, paddingHorizontal: 2 },
  chipThird: { flexGrow: 1, flexBasis: '30%', minWidth: 48 },
  num: { fontFamily: F.bold, fontSize: 15, lineHeight: 21, color: C.ink, fontVariant: ['tabular-nums'] },
  sheetImg: { width: 40, height: 40, borderRadius: 20 },
  sheetSymbol: { fontFamily: F.bold, fontSize: 18, lineHeight: 24, color: C.ink },
  sheetChange: { fontFamily: F.bold, fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  sheetPassed: { fontFamily: F.bold, fontSize: 16, lineHeight: 21, color: C.gain, fontVariant: ['tabular-nums'] },
  meta: { fontFamily: F.semi, fontSize: 12, lineHeight: 16, color: C.muted },
  checkRow: { gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.stroke },
  checkLabel: { fontFamily: F.body, fontSize: 14, lineHeight: 19, color: C.ink, flex: 1 },
  checkValue: {
    fontFamily: F.bold,
    fontSize: 14,
    lineHeight: 19,
    color: C.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  chartLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    minHeight: 48,
    minWidth: 48,
  },
  chartText: { fontFamily: F.bold, fontSize: 14, lineHeight: 19, color: C.muted },
})
