import { ReactNode, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Body, C, Card, F, H1, H2, Icon, Muted, Row } from '@/components/ui'
import { useHouseContext } from '@/features/house/house-context'
import { usd } from '@/lib/format'
import { weeklyInterestUsd } from '@/lib/ledger'

// The design kit's darker brown for text on the red risk card.
const RISK_INK = '#753D18'

export function AboutScreen() {
  const h = useHouseContext()
  const apy = h.apyPct
  const rows = [100, 1000, 10000]
  const rules = h.candidates.data?.rules
  const [stepsOpen, setStepsOpen] = useState(false)
  const [checksOpen, setChecksOpen] = useState(false)
  // Cents, as in the design ($0.06, $0.59, $5.92); the footnote says these are estimates.
  const weekly = (r: number) => (apy ? usd(weeklyInterestUsd(r, apy)) : '–')

  const steps = [
    'Add USDC to earn interest in Jupiter Lend.',
    'Interest becomes house money. Advance can also spend savings early.',
    'Sign for free and scratch your three weekly tiles.',
    'Review the checks and buy one token, or skip the week.',
    'Sell to USDC or lock the proceeds into savings.',
  ]
  // The same eight checks the server runs on every token (server/lib/candidates.js).
  const checks = [
    'Enough liquidity to sell',
    `Pool older than ${rules?.minPoolAgeDays ?? 7} days`,
    'Traded actively in 24h',
    'Nobody can mint more',
    'Nobody can freeze your tokens',
    'Not flagged as a trap',
    `Top 10 holders own ${rules?.maxTop10Pct ?? 35}% or less`,
    `Selling $5 loses under ${rules?.maxExitLossPct ?? 3}%`,
  ]

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 8, marginBottom: 4 }}>
        <H1>The honest math</H1>
        <Muted style={st.lead}>
          {apy
            ? `What a week of interest buys at ${apy.toFixed(2)}% a year.`
            : "What a week of interest buys at today's Jupiter Lend rate."}
        </Muted>
      </View>

      <Card style={st.table}>
        <View style={[st.tr, { backgroundColor: C.safe }]}>
          <Text style={[st.th, { flex: 2 }]}>Savings</Text>
          <Text style={[st.th, { flex: 3, textAlign: 'right' }]}>Interest per week</Text>
        </View>
        {rows.map((r) => (
          <View
            key={r}
            style={[st.tr, st.rowLine]}
            accessible
            accessibilityLabel={
              apy
                ? `${usd(r, { whole: true })} saved earns about ${weekly(r)} a week`
                : `${usd(r, { whole: true })} saved, rate still loading`
            }
          >
            <View style={[st.td, { flex: 2 }]}>
              <Text style={st.amount}>{usd(r, { whole: true })}</Text>
            </View>
            <View style={[st.td, { flex: 3, backgroundColor: C.cream }]}>
              <Text style={[st.amount, { color: C.goldInk, textAlign: 'right' }]}>{weekly(r)}</Text>
            </View>
          </View>
        ))}
        <View style={[st.rowLine, st.footnote]}>
          <Muted>Savings × annual rate ÷ 52. Estimates before fees. The rate can change.</Muted>
        </View>
      </Card>

      <View>
        <Collapsible title="How it works in 5 steps" open={stepsOpen} onToggle={() => setStepsOpen((o) => !o)}>
          {steps.map((s, i) => (
            <View key={i} style={st.item}>
              <Text style={[st.itemText, st.num]}>{i + 1}.</Text>
              <Text style={[st.itemText, { flex: 1 }]}>{s}</Text>
            </View>
          ))}
        </Collapsible>
        <Collapsible title="The 8 token checks" open={checksOpen} onToggle={() => setChecksOpen((o) => !o)}>
          {checks.map((c) => (
            <View key={c} style={st.item}>
              <View style={st.bulletBox}>
                <View style={st.dot} />
              </View>
              <Text style={[st.itemText, { flex: 1 }]}>{c}</Text>
            </View>
          ))}
        </Collapsible>
      </View>

      <Card tone="red">
        <Row style={{ gap: 8 }}>
          <Icon name="alert-outline" size={22} color={RISK_INK} />
          <H2 style={[st.sectionTitle, { color: RISK_INK }]}>Risks</H2>
        </Row>
        <Body style={[st.risk, { marginTop: 8 }]}>
          Tokens can fall to zero even after passing all eight checks. A prediction bet can lose its whole stake. Fees
          can exceed a week&apos;s interest.
        </Body>
        <Body style={[st.risk, { marginTop: 6 }]}>
          Advance spends savings. Even with it off, USDC can lose value and lending contracts can fail. Savings
          aren&apos;t guaranteed.
        </Body>
      </Card>
    </View>
  )
}

// A section that opens and closes; the divider sits under it.
function Collapsible({
  title,
  open,
  onToggle,
  children,
}: {
  title: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <View style={st.section}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => [st.sectionHead, pressed ? { opacity: 0.7 } : null]}
      >
        <H2 style={[st.sectionTitle, { flex: 1 }]}>{title}</H2>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={24} color={C.ink} />
      </Pressable>
      {open ? <View style={st.sectionBody}>{children}</View> : null}
    </View>
  )
}

const st = StyleSheet.create({
  lead: { fontSize: 15, lineHeight: 21 },
  table: { padding: 0, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'stretch' },
  rowLine: { borderTopWidth: 1, borderColor: C.stroke },
  th: { fontFamily: F.bold, fontSize: 14, lineHeight: 18, color: C.mint, paddingHorizontal: 14, paddingVertical: 10 },
  td: { paddingHorizontal: 14, paddingVertical: 11, justifyContent: 'center' },
  amount: { fontFamily: F.bold, fontSize: 17, lineHeight: 22, color: C.ink, fontVariant: ['tabular-nums'] },
  footnote: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14 },
  section: { borderBottomWidth: 1, borderColor: C.stroke },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  sectionBody: { paddingBottom: 16, gap: 5 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  itemText: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: C.muted },
  // minWidth, not width, so "5." never wraps at large font sizes; tabular digits keep the column even.
  num: { minWidth: 16, textAlign: 'right', fontVariant: ['tabular-nums'] },
  bulletBox: { width: 16, height: 21, justifyContent: 'center', paddingLeft: 3 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.muted },
  sectionTitle: { fontSize: 16, lineHeight: 22 },
  risk: { color: RISK_INK },
})
