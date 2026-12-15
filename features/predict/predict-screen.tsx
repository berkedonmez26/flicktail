import { Image } from 'expo-image'
import { ReactNode, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import {
  Big,
  Body,
  Busy,
  Button,
  C,
  Caption,
  Card,
  Chip,
  CloseButton,
  F,
  H1,
  H2,
  Icon,
  IconName,
  Link,
  liveStatus,
  Muted,
  Notice,
  Pill,
  Row,
  Status,
  StatusLine,
  useAction,
} from '@/components/ui'
import { useHouseContext } from '@/features/house/house-context'
import { ConnectCard } from '@/features/savings/savings-screen'
import { explorerTx } from '@/lib/confirm'
import { compactUsd, floorCents, usd } from '@/lib/format'
import type { OrderStatus, PredictEvent, PredictOption, PredictPosition } from './types'

const COINS = require('@/assets/images/brand/coins.png')

const TERMS_URL = 'https://docs.jup.ag/user-docs/legal/terms-of-use.md'
const STAKES = [5, 7.5, 10]
// No new bets this close to the close: the order fills a little after it is placed.
const LAST_CALL_MS = 5 * 60_000
const FEE_NOTE = 'Fees are about 4-6% (Jupiter 2% plus Polymarket), and again if you sell early.'

// The 18+ confirmation is remembered until the app closes, never stored.
let confirmedThisSession = false

type Stage = 'swap' | 'order' | 'filling'
type Staged = { stage: Stage; usd: number } | null
type Action = ReturnType<typeof useAction>
type Pick = { event: PredictEvent; option: PredictOption }

const optionKey = (o: PredictOption) => `${o.marketId}:${o.isYes ? 'yes' : 'no'}`

// "41¢ (41%)": the price of one contract is also the market's chance.
function cents(price: number): string {
  if (!(price > 0 && price < 1)) return '–'
  const c = Math.round(price * 100)
  return `${c}¢ (${c}%)`
}

function closesIn(closeTime: number, now: number): string {
  if (!Number.isFinite(closeTime)) return ''
  if (closeTime <= now) return 'closed'
  const min = Math.floor((closeTime - now) / 60_000)
  if (min < 1) return 'closes in under a minute'
  if (min < 60) return `closes in ${min} min`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `closes in ${hours} h ${min % 60} min`
  const days = Math.floor(hours / 24)
  return days === 1 ? `closes in 1 day ${hours % 24} h` : `closes in ${days} days`
}

// "Avengers: Doomsday · Yes" -> name and side, so a long name never hides the side.
function splitLabel(label: string): { name: string; side: string | null } {
  const i = label.lastIndexOf(' · ')
  if (i < 0) return { name: label, side: null }
  return { name: label.slice(0, i), side: label.slice(i + 3) }
}

const chipLabel = (v: number) => (Number.isInteger(v) ? `$${v}` : usd(v))
const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)
const contractsText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

// Under half a cent counts as zero, so a gain or loss never shows as "−$0.00".
const roundPnl = (pnl: number) => (Math.abs(pnl) < 0.005 ? 0 : pnl)

// "+$0.06 (24%)": every gain or loss gets a sign and a number.
function signedPnl(pnl: number, cost: number): string {
  const pct = cost > 0 ? ` (${Math.abs(Math.round((pnl / cost) * 100))}%)` : ''
  return `${pnl >= 0 ? '+' : ''}${usd(pnl)}${pct}`
}

function stageText(s: NonNullable<Staged>): string {
  if (s.stage === 'swap') return `Step 1 of 2: approve moving ${usd(s.usd)} out of savings`
  if (s.stage === 'order') return 'Step 2 of 2: approve the bet'
  return 'Waiting for the order to fill…'
}

function betResult(status: OrderStatus, amount: number, label: string, signature: string): Status {
  const url = explorerTx(signature)
  if (status === 'filled')
    return { tone: 'ok', text: `Bet placed: ${usd(amount)} on ${label}. It is in Your bets below.`, url }
  if (status === 'failed')
    return {
      tone: 'error',
      text: 'The order did not fill. Jupiter sends the money back to your wallet (often as JupUSD). Save it under Your bets, or USDC with Add savings on the Savings tab.',
      url,
    }
  if (status === 'partiallyfilled')
    return { tone: 'info', text: 'Part of the bet has filled so far. Check Your bets below in a minute.', url }
  return { tone: 'info', text: 'Bet sent. It is still filling, so check Your bets below in a minute.', url }
}

// A clock for the countdowns.
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

function Thumb({ uri, size }: { uri: string | null; size: number }) {
  return uri ? (
    <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 12 }} contentFit="cover" />
  ) : (
    <View style={[styles.thumbEmpty, { width: size, height: size }]}>
      <Icon name="chart-timeline-variant" size={Math.round(size / 2)} color={C.goldInk} />
    </View>
  )
}

// Icon on the left, text on the right: used for the small notes in the bet panel and cards.
function IconLine({ icon, color = C.muted, children }: { icon: IconName; color?: string; children: ReactNode }) {
  return (
    <Row style={{ gap: 8, alignItems: 'flex-start' }}>
      <View style={{ marginTop: 1 }}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Row>
  )
}

// Centred empty or loading state inside a card (design p07 A/B).
function EmptyCard({ icon, title, children }: { icon?: IconName; title?: string; children?: ReactNode }) {
  return (
    <Card style={styles.emptyCard}>
      {icon ? <Icon name={icon} size={32} color={C.safe} /> : null}
      {title ? <Text style={styles.emptyTitle}>{title}</Text> : null}
      {children}
    </Card>
  )
}

function Checkbox({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onToggle} style={styles.checkRow}>
      <View style={[styles.checkBox, checked ? styles.checkBoxOn : null]}>
        {checked ? <Icon name="check" size={17} color={C.surface} /> : null}
      </View>
      <Body style={{ flex: 1 }}>{children}</Body>
    </Pressable>
  )
}

// House money available now vs the $5 minimum. goTo is optional: "Review Advance" shows only when
// the parent can switch tabs.
function JarCard({ goTo }: { goTo?: (tab: 'savings') => void }) {
  const h = useHouseContext()
  const n = h.numbers
  const min = h.predict.minUsd
  if (!n) {
    return (
      <Card tone="gold">
        <Busy label="Reading your house money…" />
      </Card>
    )
  }
  const have = n.spendableUsd
  const ready = have >= min * 1.006 - 1e-9
  const share = Math.max(0, Math.min(1, have / min))
  const advanceOn = !!h.ledger?.advanceOn
  // Savings at which the advance alone reaches the minimum, at today's rate.
  const advancePerDollar = (h.apyPct / 100 / 52) * h.advanceWeeks
  const needSavings = advancePerDollar > 0 ? min / advancePerDollar : null
  return (
    <>
      <Card tone="gold">
        <Row style={{ gap: 12, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Row style={{ gap: 8, flexWrap: 'wrap' }}>
              <Icon name="circle-multiple-outline" size={22} color={C.goldInk} />
              <Text style={styles.jarLabel}>House money</Text>
            </Row>
            <View style={{ marginTop: 6 }}>
              <Big size={34} color={C.goldInk}>
                {usd(floorCents(have))}
                {ready ? null : <Text style={styles.jarOf}> of {usd(min)}</Text>}
              </Big>
            </View>
          </View>
          <Image source={COINS} style={styles.coins} contentFit="contain" accessibilityIgnoresInvertColors />
        </Row>
        {ready ? null : (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${share * 100}%` }]} />
          </View>
        )}
        {ready ? (
          <Body style={{ marginTop: 10, color: C.goldInk }}>
            Enough for a bet (the minimum is {usd(min)}){advanceOn ? ', including the advance' : ''}. Pick an option below. Your savings stay put.
          </Body>
        ) : null}
      </Card>
      {!ready ? (
        <Card>
          <H2>Not enough house money yet</H2>
          <View style={{ gap: 6, marginTop: 6 }}>
            <Body>
              Bets start at {usd(min)}. Interest{advanceOn ? ' and the advance fill' : ' fills'} this up.
            </Body>
            {needSavings !== null ? (
              <Muted>
                At today&apos;s rate ({h.apyPct.toFixed(2)}% a year), the advance reaches {usd(min)} once savings are
                about {usd(Math.ceil(needSavings), { whole: true })}.
                {n.principalUsd < needSavings ? ` You have ${usd(n.principalUsd)}.` : ''}
              </Muted>
            ) : null}
            {!advanceOn ? (
              <Notice tone="gold" style={{ marginTop: 4 }}>
                <Body style={{ color: C.goldInk }}>
                  The advance is off. Switch it on in the Savings tab to bet future interest now.
                </Body>
              </Notice>
            ) : needSavings !== null && n.principalUsd >= needSavings ? (
              <Muted>Part of your advance is already in use. Interest frees it up again over time.</Muted>
            ) : null}
          </View>
          {goTo ? (
            <Button kind="ghost" title="Review Advance" onPress={() => goTo('savings')} style={{ marginTop: 12 }} />
          ) : null}
        </Card>
      ) : null}
    </>
  )
}

function EventCard({
  event,
  now,
  canBet,
  picked,
  onPick,
  children,
}: {
  event: PredictEvent
  now: number
  canBet: boolean
  picked: string | null
  onPick: (o: PredictOption) => void
  children?: ReactNode
}) {
  const [rules, setRules] = useState(false)
  const tappable = canBet && event.closeTime - now >= LAST_CALL_MS
  return (
    <Card>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <Thumb uri={event.imageUrl} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{event.title}</Text>
          <Caption style={{ marginTop: 3 }}>
            {capital(event.category)} · {closesIn(event.closeTime, now)} · {compactUsd(event.volumeUsd)} traded
          </Caption>
        </View>
      </Row>
      <Row style={{ gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'stretch' }}>
        {event.options.map((o) => {
          const on = picked === optionKey(o)
          const { name, side } = splitLabel(o.label)
          return (
            <Pressable
              key={optionKey(o)}
              disabled={!tappable}
              onPress={() => onPick(o)}
              accessibilityRole={tappable ? 'button' : 'text'}
              accessibilityState={{ selected: on, disabled: !tappable }}
              style={({ pressed }) => [styles.option, on ? styles.optionOn : null, pressed ? { opacity: 0.85 } : null]}
            >
              {/* One full-width row per option, so long names never break mid-word. */}
              <Text style={styles.optionName} numberOfLines={2}>
                {name}
                {side ? <Text style={{ color: side === 'No' ? C.loss : C.gain }}> · {side}</Text> : null}
              </Text>
              <Text style={styles.optionPrice}>{cents(o.priceUsd)}</Text>
            </Pressable>
          )
        })}
      </Row>
      {event.rules ? (
        <>
          <Pressable
            onPress={() => setRules(!rules)}
            accessibilityRole="button"
            accessibilityState={{ expanded: rules }}
            style={styles.rulesBtn}
          >
            <Icon name={rules ? 'chevron-up' : 'text-box-outline'} size={18} color={C.safe} />
            <Text style={styles.rulesText}>{rules ? 'Hide rules' : 'Rules'}</Text>
          </Pressable>
          {rules ? <Muted>{event.rules}</Muted> : null}
        </>
      ) : null}
      {children}
    </Card>
  )
}

function BetPanel({
  event,
  option,
  listed,
  canBet,
  now,
  locked,
  bet,
  staged,
  setStaged,
  onClose,
  standalone,
}: {
  event: PredictEvent
  option: PredictOption
  listed: boolean
  canBet: boolean
  now: number
  locked: boolean
  bet: Action
  staged: Staged
  setStaged: (s: Staged) => void
  onClose: () => void
  standalone?: boolean // its own card (the market left the list) instead of inside the market's card
}) {
  const h = useHouseContext()
  const min = h.predict.minUsd
  const spendable = h.numbers?.spendableUsd ?? 0
  // The swap out of savings takes about 0.5% more than the stake (rate buffer), so leave room for it.
  const affordable = STAKES.filter((v) => v >= min - 1e-9 && v * 1.006 <= spendable + 1e-9)
  // While a bet is under way its stake has already left house money: keep showing that stake.
  const [placing, setPlacing] = useState<number | null>(null)
  const chips = bet.busy && placing !== null ? [placing] : affordable
  const [chosen, setChosen] = useState<number | null>(null)
  const stake = chosen !== null && chips.includes(chosen) ? chosen : (chips[0] ?? 0)
  const [adult, setAdult] = useState(confirmedThisSession)
  const price = option.priceUsd
  // Once a bet is under way, the panel keeps showing it rather than a new blocker.
  const blocker = bet.busy
    ? null
    : !listed
    ? 'This market is no longer listed.'
    : !canBet
      ? 'Betting is not available right now.'
      : event.closeTime - now < LAST_CALL_MS
        ? 'Too close to closing for a new bet.'
        : !(price > 0 && price < 1)
          ? 'No price right now. Try again in a minute.'
          : null
  const lowSol = h.balances.isSuccess && h.walletSol < 0.01

  return (
    <View style={[{ gap: 12 }, standalone ? null : styles.panelDivider]}>
      <Row style={{ justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.panelTitle}>Bet on {option.label}</Text>
          <Muted style={{ marginTop: 4 }}>
            Price now <Text style={styles.num}>{cents(price)}</Text>: what the market thinks the chance is.
          </Muted>
        </View>
        {!bet.busy ? <CloseButton onPress={onClose} /> : null}
      </Row>

      {blocker ? (
        <Notice tone="red">
          <Body style={{ color: C.loss }}>{blocker}</Body>
        </Notice>
      ) : chips.length === 0 ? (
        <Notice tone="gold">
          <Body style={{ color: C.goldInk }}>
            A {usd(min)} bet needs about {usd(Math.ceil(min * 1.006 * 100) / 100)} of house money (the move out of savings takes a
            little extra). You have {usd(floorCents(spendable))}.
          </Body>
        </Notice>
      ) : (
        <>
          <Row style={{ gap: 6, flexWrap: 'wrap' }}>
            {chips.map((v) => (
              <Chip
                key={v}
                label={chipLabel(v)}
                selected={stake === v}
                disabled={bet.busy}
                onPress={() => setChosen(v)}
                style={{ minWidth: 80 }}
              />
            ))}
          </Row>
          <Row style={{ justifyContent: 'space-between', gap: 12 }}>
            <Body style={{ flex: 1 }}>Pays if right, before fees</Body>
            <Text style={styles.payout}>about {usd(stake / price)}</Text>
          </Row>
        </>
      )}

      <Notice tone="gold">
        <IconLine icon="information-outline" color={C.goldInk}>
          <Body style={{ color: C.goldInk }}>{FEE_NOTE}</Body>
        </IconLine>
      </Notice>
      <Checkbox
        checked={adult}
        onToggle={() => {
          confirmedThisSession = !adult
          setAdult(!adult)
        }}
      >
        I am 18+, prediction bets are legal where I live, and I am not using a VPN
      </Checkbox>
      <IconLine icon="wallet-outline">
        <Muted>Two approvals: one moves house money out of savings, one places the bet.</Muted>
      </IconLine>
      <IconLine icon="alert-outline" color={C.loss}>
        <Muted>
          You can lose the whole stake. Bets go through Jupiter (beta) to Polymarket. <Link url={TERMS_URL}>Jupiter terms</Link>
        </Muted>
      </IconLine>
      {lowSol ? (
        <IconLine icon="alert-circle-outline" color={C.loss}>
          <Muted style={{ color: C.loss }}>
            Your wallet is low on SOL. Add about 0.01 SOL for network fees and account rent.
          </Muted>
        </IconLine>
      ) : null}

      <Button
        kind="gold"
        title={
          bet.busy
            ? 'Placing your bet…'
            : h.wallet.readOnly
              ? 'Connect your own wallet to bet'
              : chips.length === 0
                ? 'Not enough house money yet'
                : `Bet ${usd(stake)} on ${option.label}`
        }
        disabled={locked || h.wallet.readOnly || !adult || !!blocker || chips.length === 0 || stake < min}
        onPress={() => {
          const amount = stake
          setPlacing(amount)
          setStaged(null)
          return bet.act('Getting your bet ready…', async () => {
            const r = await h.predict.placeBet(option, event, amount, (stage) => {
              setStaged({ stage, usd: amount })
              // The step line says what to approve; the status line shows wallet or Solana progress.
              bet.setStatus(null)
            })
            h.predict.positions.refetch()
            return betResult(r.status, amount, option.label, r.signature)
          })
        }}
      />
      {bet.busy && staged ? (
        <IconLine icon={staged.stage === 'filling' ? 'timer-sand' : 'wallet-outline'} color={C.ink}>
          <Body style={{ fontFamily: F.bold }}>{stageText(staged)}</Body>
        </IconLine>
      ) : null}
      {/* While the order fills, the step line says so; "Confirming on Solana" would be wrong there. */}
      <StatusLine status={bet.busy ? (staged?.stage === 'filling' ? null : liveStatus(bet.status, h.pending)) : bet.status} />
    </View>
  )
}

const STATES: Record<PredictPosition['state'], { label: string; tone?: 'gold' | 'green' | 'red' | 'blue' | 'plain' }> =
  {
    open: { label: 'Open', tone: 'blue' },
    awaiting: { label: 'Awaiting result', tone: 'gold' },
    won: { label: 'Won', tone: 'green' },
    lost: { label: 'Lost', tone: 'red' },
    claimed: { label: 'Claimed', tone: 'green' },
    cancelled: { label: 'Refunded', tone: 'plain' },
  }

function PositionCard({
  x,
  now,
  locked,
  act,
}: {
  x: PredictPosition
  now: number
  locked: boolean
  act: Action['act']
}) {
  const h = useHouseContext()
  const side = x.isYes ? 'Yes' : 'No'
  const value =
    x.valueUsd ??
    (x.state === 'won' || x.state === 'claimed'
      ? x.payoutUsd
      : x.state === 'lost'
        ? 0
        : x.state === 'cancelled'
          ? x.costUsd
          : null)
  const rawPnl = x.pnlUsd ?? (value != null ? value - x.costUsd : null)
  const pnl = rawPnl == null ? null : roundPnl(rawPnl)
  const st = STATES[x.state] ?? { label: String(x.state) }
  const canClaim = x.claimable && !x.claimed
  const note =
    x.state === 'open'
      ? x.closeTime
        ? capital(closesIn(x.closeTime, now)) + '.'
        : null
      : x.state === 'awaiting'
        ? 'The market has closed. Waiting for the result.'
        : x.state === 'won' && canClaim
          ? 'You won. Claim it now, or Jupiter claims it for you after about a day.'
          : x.state === 'cancelled'
            ? 'The market was cancelled, so the stake is refunded.'
            : null

  return (
    <Card>
      <Row style={{ gap: 12, alignItems: 'flex-start' }}>
        <Thumb uri={x.imageUrl} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{x.eventTitle || x.title}</Text>
          <Muted style={{ marginTop: 2 }}>
            {x.title && x.title !== x.eventTitle ? `${x.title} · ` : ''}
            <Text style={{ fontFamily: F.bold, color: x.isYes ? C.gain : C.loss }}>{side}</Text> ·{' '}
            {contractsText(x.contracts)} contracts · cost {usd(x.costUsd)}
          </Muted>
          <View style={{ marginTop: 6 }}>
            <Pill tone={st.tone}>{st.label}</Pill>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.value}>{usd(value)}</Text>
          <Text style={[styles.pnl, { color: pnl == null ? C.muted : pnl >= 0 ? C.gain : C.loss }]}>
            {pnl == null ? 'value' : signedPnl(pnl, x.costUsd)}
          </Text>
        </View>
      </Row>
      {note ? <Muted style={{ marginTop: 10 }}>{note}</Muted> : null}
      {canClaim ? (
        <Button
          kind="gold"
          icon="trophy-outline"
          title={x.payoutUsd != null ? `Claim ${usd(x.payoutUsd)}` : 'Claim'}
          disabled={locked}
          style={{ marginTop: 12 }}
          onPress={() =>
            act('Approve the claim in your wallet…', async () => {
              const r = await h.predict.claim(x)
              h.predict.positions.refetch()
              return {
                tone: 'ok',
                // arrivedUsd is 0 when the payout had not reached the wallet within about a minute.
                text:
                  r.arrivedUsd > 0
                    ? 'Claimed. The payout is in your wallet.'
                    : 'Claimed. The payout can take a few minutes to reach your wallet.',
                url: explorerTx(r.signature),
              }
            })
          }
        />
      ) : null}
      {x.state === 'open' ? (
        <>
          <Button
            kind="ghost"
            title={x.valueUsd != null ? `Sell now for about ${usd(x.valueUsd)}` : 'Sell now'}
            disabled={locked}
            style={{ marginTop: 12 }}
            onPress={() =>
              act('Approve the sale in your wallet…', async () => {
                const r = await h.predict.sell(x)
                h.predict.positions.refetch()
                // filled is false when the sale order had not filled (or failed) within about a minute.
                if (!r.filled)
                  return {
                    tone: 'info',
                    text: 'Sale sent, but it has not filled yet. Check Your bets in a minute.',
                    url: explorerTx(r.signature),
                  }
                return {
                  tone: 'ok',
                  text:
                    r.arrivedUsd > 0
                      ? 'Sold. The money is in your wallet.'
                      : 'Sold. The money can take a few minutes to reach your wallet.',
                  url: explorerTx(r.signature),
                }
              })
            }
          />
          <Muted style={{ marginTop: 6 }}>Selling early pays the fee again (about 4-6%).</Muted>
        </>
      ) : null}
    </Card>
  )
}

// goTo is optional, like on the Bag screen: the "Review Advance" button shows only when it is passed.
export function PredictScreen({ goTo }: { goTo?: (tab: 'savings') => void } = {}) {
  const h = useHouseContext()
  const p = h.predict
  const now = useNow(15_000)
  const [pick, setPick] = useState<Pick | null>(null)
  const [staged, setStaged] = useState<Staged>(null)
  const bet = useAction()
  const pos = useAction()
  const save = useAction()
  const back = useAction()

  useEffect(() => {
    p.list.refetch()
    if (h.owner) p.positions.refetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h.owner])

  const list = p.list.data
  const events = list?.events ?? []
  const min = p.minUsd
  const mine = bet.busy || pos.busy || save.busy || back.busy
  // One money transaction at a time, even if it was started on another tab.
  const locked = mine || h.pending !== null
  const canBet = !!h.owner && p.allowed && list?.tradingActive !== false
  const blockedReason = p.blockedReason
  const show = (a: Action): Status => (a.busy ? liveStatus(a.status, h.pending) : a.status)

  // The picked option, with fresh prices whenever the list refreshes.
  const freshEvent = pick ? events.find((e) => e.eventId === pick.event.eventId) : undefined
  const freshOption =
    pick && freshEvent ? freshEvent.options.find((o) => optionKey(o) === optionKey(pick.option)) : undefined
  const pickedKey = pick ? optionKey(pick.option) : null

  const choose = (event: PredictEvent, option: PredictOption) => {
    if (bet.busy) return
    const same = pick?.event.eventId === event.eventId && pickedKey === optionKey(option)
    setPick(same ? null : { event, option })
    bet.setStatus(null)
  }

  const panel = pick ? (
    <BetPanel
      event={freshEvent ?? pick.event}
      option={freshOption ?? pick.option}
      listed={!!freshOption}
      canBet={canBet}
      now={now}
      locked={locked}
      bet={bet}
      staged={staged}
      setStaged={setStaged}
      onClose={() => {
        setPick(null)
        bet.setStatus(null)
      }}
      standalone={!freshOption}
    />
  ) : null

  const positions = p.positions.data ?? []

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <H1>Predictions</H1>
        <Muted>Bet house money on real-world questions from Polymarket.</Muted>
      </View>

      {!h.owner ? <ConnectCard /> : null}

      {/* While the market list first loads, the loading card below says so (no red "off" card yet). */}
      {!p.allowed && (blockedReason || list) && !(p.list.isLoading && !list) ? (
        <Card tone="red">
          <Row style={{ gap: 10, alignItems: 'flex-start' }}>
            <View style={{ marginTop: 1 }}>
              <Icon name="cancel" size={22} color={C.loss} />
            </View>
            <View style={{ flex: 1 }}>
              <H2>Betting is paused</H2>
              <Body style={{ marginTop: 4 }}>
                {blockedReason ?? 'Betting is paused right now.'}
              </Body>
              <Muted style={{ marginTop: 6 }}>You can still look at the odds.</Muted>
            </View>
          </Row>
        </Card>
      ) : null}

      {h.owner && p.allowed ? <JarCard goTo={goTo} /> : null}

      {/* Hidden while a bet is under way: between its two approvals the stake is briefly "stranded". */}
      {h.owner && p.strandedUsd > 0 && !bet.busy ? (
        <Card tone="gold">
          <IconLine icon="wallet-outline" color={C.goldInk}>
            <Body style={{ fontFamily: F.bold, color: C.goldInk }}>
              {usd(p.strandedUsd, { tiny: true })} left savings for a bet that was not placed.
            </Body>
            <Body style={{ marginTop: 4, color: C.goldInk }}>
              It is in your wallet. Put it back and it counts as house money again.
            </Body>
          </IconLine>
          <Button
            icon="lock-outline"
            title="Put it back into savings"
            disabled={locked}
            style={{ marginTop: 12 }}
            onPress={() =>
              back.act('Approve moving it back into savings…', async () => {
                const r = await p.returnStranded()
                // Bets whose order may still land are skipped for now (see Predict.returnStranded).
                const later =
                  r.skipped > 0
                    ? ` ${r.skipped === 1 ? 'One bet is' : `${r.skipped} bets are`} still being checked; try again in a minute.`
                    : ''
                // No signature: nothing was left to move (an earlier return landed, or the bet went through).
                if (!r.signature)
                  return {
                    tone: 'ok',
                    text: `Nothing left to move: it is already back in savings, or the bet went through and is in Your bets.${later}`,
                  }
                return { tone: 'ok', text: `Back in savings as house money.${later}`, url: explorerTx(r.signature) }
              })
            }
          />
        </Card>
      ) : null}
      <StatusLine status={show(back)} />

      {/* A transaction started on another tab: say why the buttons here are off. */}
      {h.pending !== null && !mine ? <StatusLine status={liveStatus(null, h.pending)} /> : null}

      <H2 style={{ marginTop: 4 }}>Markets</H2>
      {list?.tradingActive === false ? (
        <Notice tone="gold">
          <IconLine icon="pause-circle-outline" color={C.goldInk}>
            <Body style={{ color: C.goldInk }}>
              Jupiter has paused betting for now. You can still look at the odds.
            </Body>
          </IconLine>
        </Notice>
      ) : null}
      {pick && !freshOption ? <Card>{panel}</Card> : null}
      {p.list.isLoading && !list ? (
        <EmptyCard>
          <Busy label="Loading markets…" />
        </EmptyCard>
      ) : !list ? (
        <Card>
          <Notice tone="red">
            <Body style={{ color: C.loss }}>
              Could not load markets{p.list.error ? `: ${p.list.error.message}` : '.'}
            </Body>
          </Notice>
          <Button
            kind="ghost"
            icon="refresh"
            title="Try again"
            onPress={() => p.list.refetch()}
            style={{ marginTop: 12 }}
          />
        </Card>
      ) : events.length === 0 ? (
        <EmptyCard icon="chart-timeline-variant" title="No markets open right now">
          <Muted style={{ textAlign: 'center' }}>Check back soon.</Muted>
        </EmptyCard>
      ) : (
        events.map((e) => {
          const mineHere = !!freshOption && pick?.event.eventId === e.eventId
          return (
            <EventCard
              key={e.eventId}
              event={e}
              now={now}
              canBet={canBet}
              picked={mineHere ? pickedKey : null}
              onPick={(o) => choose(e, o)}
            >
              {mineHere ? panel : null}
            </EventCard>
          )
        })
      )}
      {list && p.list.error ? <Muted>Could not refresh the odds: {p.list.error.message}</Muted> : null}

      {h.owner ? (
        <>
          <H2 style={{ marginTop: 4 }}>Your bets</H2>
          {p.unsavedUsd > 0 ? (
            <Card tone="green">
              <Row style={{ gap: 10, alignItems: 'flex-start' }}>
                <View style={{ marginTop: 2 }}>
                  <Icon name="cash-multiple" size={22} color={C.gain} />
                </View>
                <H2 style={{ flex: 1 }}>Winnings in your wallet: {usd(p.unsavedUsd, { tiny: true })}</H2>
              </Row>
              <Muted style={{ marginTop: 4 }}>
                Save them and they become protected savings, like money you put in.
              </Muted>
              <Button
                icon="lock-outline"
                title="Save winnings"
                disabled={locked}
                style={{ marginTop: 12 }}
                onPress={() =>
                  save.act('Approve moving your winnings into savings…', async () => {
                    const r = await p.saveWinnings()
                    return {
                      tone: 'ok',
                      text: 'Saved. Your winnings are now protected savings.',
                      url: explorerTx(r.signature),
                    }
                  })
                }
              />
            </Card>
          ) : null}
          {p.jupUsdInWallet >= 0.01 ? (
            <Card tone="green">
              <IconLine icon="cash-multiple" color={C.gain}>
                <H2>JupUSD in your wallet: {usd(p.jupUsdInWallet, { tiny: true })}</H2>
                <Muted style={{ marginTop: 4 }}>
                  Payouts, refunds and sales often arrive as JupUSD, sometimes later (Jupiter claims wins for you after a day).
                  Save it and it becomes protected savings.
                </Muted>
              </IconLine>
              <Button
                icon="lock-outline"
                title="Save JupUSD into savings"
                disabled={locked}
                style={{ marginTop: 12 }}
                onPress={() =>
                  save.act('Approve moving your JupUSD into savings…', async () => {
                    const r = await p.saveJupUsd()
                    return { tone: 'ok', text: 'Saved. It is now protected savings.', url: explorerTx(r.signature) }
                  })
                }
              />
            </Card>
          ) : null}
          <StatusLine status={show(save)} />
          {p.positions.isLoading && !p.positions.data ? (
            <EmptyCard>
              <Busy label="Reading your bets from Jupiter…" />
            </EmptyCard>
          ) : p.positions.error && !p.positions.data ? (
            <Card>
              <Notice tone="red">
                <Body style={{ color: C.loss }}>Could not load your bets: {p.positions.error.message}</Body>
              </Notice>
              <Button
                kind="ghost"
                icon="refresh"
                title="Try again"
                onPress={() => p.positions.refetch()}
                style={{ marginTop: 12 }}
              />
            </Card>
          ) : positions.length === 0 ? (
            <EmptyCard icon="ticket-outline" title="No bets yet">
              <Muted style={{ textAlign: 'center' }}>Bets you place show up here.</Muted>
            </EmptyCard>
          ) : (
            positions.map((x) => <PositionCard key={x.pubkey} x={x} now={now} locked={locked} act={pos.act} />)
          )}
          <StatusLine status={show(pos)} />
        </>
      ) : null}

      <Muted style={{ marginTop: 4 }}>
        Bets are placed on Polymarket markets through Jupiter (beta). You can lose the whole stake. Minimum{' '}
        {chipLabel(min)}. Only house money is used. Payouts that arrive later as USDC can be saved with Add savings on the
        Savings tab. <Link url={TERMS_URL}>Jupiter terms</Link>
      </Muted>
    </View>
  )
}

const styles = StyleSheet.create({
  thumbEmpty: { borderRadius: 12, backgroundColor: C.cream, alignItems: 'center', justifyContent: 'center' },
  emptyCard: { alignItems: 'center', paddingVertical: 24, gap: 8 },
  emptyTitle: { fontFamily: F.bold, fontSize: 17, lineHeight: 23, color: C.ink, textAlign: 'center' },
  checkRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: 48, paddingVertical: 4 },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: C.ink,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -1,
  },
  checkBoxOn: { backgroundColor: C.safe, borderColor: C.safe },
  jarLabel: { fontFamily: F.bold, fontSize: 17, lineHeight: 22, color: C.goldInk, flexShrink: 1 },
  jarOf: { fontFamily: F.body, fontSize: 16, letterSpacing: 0, color: C.goldInk },
  coins: { width: 84, height: 66 },
  track: { height: 10, borderRadius: 5, backgroundColor: C.creamEdge, marginTop: 12, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: C.play, borderWidth: 1, borderColor: C.playEdge },
  title: { fontFamily: F.bold, fontSize: 16, lineHeight: 21, color: C.ink },
  option: {
    flexBasis: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderWidth: 1.5,
    borderColor: C.stroke,
    backgroundColor: C.surface,
    borderRadius: 13,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  optionOn: { backgroundColor: C.cream, borderColor: C.playEdge },
  optionName: { flex: 1, fontFamily: F.bold, fontSize: 15, lineHeight: 20, color: C.ink },
  optionSide: { fontFamily: F.bold, fontSize: 14, lineHeight: 19 },
  optionPrice: {
    fontFamily: F.bold,
    fontSize: 14,
    lineHeight: 19,
    color: C.ink,
    fontVariant: ['tabular-nums'],
  },
  rulesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    minWidth: 48,
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  rulesText: { fontFamily: F.semi, fontSize: 14, color: C.safe },
  panelDivider: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderColor: C.stroke },
  panelTitle: { fontFamily: F.display, fontSize: 22, lineHeight: 27, color: C.ink, letterSpacing: -0.4 },
  num: { fontFamily: F.bold, color: C.ink, fontVariant: ['tabular-nums'] },
  payout: { fontFamily: F.bold, fontSize: 16, color: C.ink, fontVariant: ['tabular-nums'] },
  value: { fontFamily: F.bold, fontSize: 18, lineHeight: 23, color: C.ink, fontVariant: ['tabular-nums'] },
  pnl: { fontFamily: F.bold, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
})
