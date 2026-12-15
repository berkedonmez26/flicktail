import { Image } from 'expo-image'
import { useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Body, Button, C, Caption, F, Icon, Muted, Row, Sheet } from '@/components/ui'
import { AboutScreen } from '@/features/about/about-screen'
import { BagScreen } from '@/features/bag/bag-screen'
import { CardScreen } from '@/features/card/card-screen'
import { useHouseContext } from '@/features/house/house-context'
import { PredictScreen } from '@/features/predict/predict-screen'
import { SavingsScreen } from '@/features/savings/savings-screen'
import { shortAddress, usd } from '@/lib/format'

type Tab = 'savings' | 'card' | 'predict' | 'bag' | 'about'
// Play tabs (Card, Predict) light up gold; the others light up mint.
// Tab icons from the Flicktail kit, drawn once per state (off, on).
const TABS: { id: Tab; label: string; off: number; on: number; play?: boolean }[] = [
  { id: 'savings', label: 'Savings', off: require('@/assets/images/tabs/savings-muted.png'), on: require('@/assets/images/tabs/savings-safe.png') },
  { id: 'card', label: 'Card', off: require('@/assets/images/tabs/card-muted.png'), on: require('@/assets/images/tabs/card-ink.png'), play: true },
  { id: 'predict', label: 'Predict', off: require('@/assets/images/tabs/predict-muted.png'), on: require('@/assets/images/tabs/predict-ink.png'), play: true },
  { id: 'bag', label: 'Bag', off: require('@/assets/images/tabs/bag-muted.png'), on: require('@/assets/images/tabs/bag-safe.png') },
  { id: 'about', label: 'Math', off: require('@/assets/images/tabs/math-muted.png'), on: require('@/assets/images/tabs/math-safe.png') },
]

const LOGO = require('@/assets/images/brand/logo-mark.png')

export default function HomeScreen() {
  const h = useHouseContext()
  const [tab, setTab] = useState<Tab>('savings')
  const [scroll, setScroll] = useState(true)
  const [walletOpen, setWalletOpen] = useState(false)
  const house = h.numbers ? h.numbers.earnedUsd : null
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Row style={{ gap: 10, flex: 1 }}>
          <Image source={LOGO} style={styles.logo} contentFit="contain" accessibilityIgnoresInvertColors />
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>Flicktail</Text>
            {h.owner ? (
              <Row style={{ gap: 6 }}>
                <View style={styles.dot} />
                <Text style={styles.headerSub} numberOfLines={1}>
                  {shortAddress(h.owner)} · {house === null ? '…' : `${usd(house, { tiny: true })} house`}
                </Text>
              </Row>
            ) : null}
          </View>
        </Row>
        {h.owner ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Wallet"
            onPress={() => setWalletOpen(true)}
            style={({ pressed }) => [styles.walletBtn, pressed ? { opacity: 0.8 } : null]}
          >
            <Icon name="wallet-outline" size={22} color={C.ink} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView key={tab} style={{ flex: 1 }} contentContainerStyle={styles.content} scrollEnabled={scroll} keyboardShouldPersistTaps="handled">
        {tab === 'savings' ? <SavingsScreen /> : null}
        {tab === 'card' ? <CardScreen goTo={setTab} setScrollEnabled={setScroll} /> : null}
        {tab === 'predict' ? <PredictScreen goTo={setTab} /> : null}
        {tab === 'bag' ? <BagScreen goTo={setTab} /> : null}
        {tab === 'about' ? <AboutScreen /> : null}
      </ScrollView>

      {/* Always on screen, so every view that shows CoinGecko data carries the credit. */}
      <Row style={styles.credit}>
        <View style={styles.cgDot} />
        <Caption>Data by CoinGecko API</Caption>
      </Row>

      <View style={styles.tabs}>
        {TABS.map((t) => {
          const on = tab === t.id
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                setTab(t.id)
                setScroll(true)
              }}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: on }}
            >
              <View style={[styles.tabPill, on ? { backgroundColor: t.play ? '#FFDA75' : C.mint } : null]}>
                <Image source={on ? t.on : t.off} style={styles.tabIcon} contentFit="contain" accessible={false} />
              </View>
              <Text style={[styles.tabText, on ? { color: t.play ? C.ink : C.safe, fontFamily: F.bold } : null]}>{t.label}</Text>
            </Pressable>
          )
        })}
      </View>

      <Sheet visible={walletOpen} title="Wallet" onClose={() => setWalletOpen(false)}>
        {h.owner ? (
          <View style={{ gap: 12 }}>
            <Body selectable>{h.owner}</Body>
            {h.wallet.readOnly ? <Muted>Read-only: this wallet is shown without connecting it.</Muted> : null}
            <Button
              kind="ghost"
              icon="open-in-new"
              title="View on Solscan"
              onPress={() => Linking.openURL(`https://solscan.io/account/${h.owner}`)}
            />
            <Button
              kind="ghost"
              icon="logout"
              title={h.pending === 'confirming' ? 'Wait for the transaction to confirm' : 'Disconnect'}
              disabled={h.pending === 'confirming'}
              onPress={() => {
                setWalletOpen(false)
                h.wallet.disconnect()
              }}
            />
          </View>
        ) : null}
      </Sheet>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.paper },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 10, gap: 12 },
  logo: { width: 40, height: 36 },
  brand: { fontFamily: F.display, fontSize: 24, lineHeight: 28, color: C.ink, letterSpacing: -0.4 },
  headerSub: { fontFamily: F.semi, fontSize: 13, lineHeight: 17, color: C.muted, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#2DB37A' },
  walletBtn: {
    width: 48,
    height: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: C.stroke,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 20, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  // Sits at the bottom when the page is short, and 24 dp below the content otherwise (gap + padding).
  credit: { gap: 6, justifyContent: 'center', paddingVertical: 6 },
  cgDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#8DC63F', borderWidth: 3, borderColor: '#E3F2CF' },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: C.stroke, backgroundColor: C.surface, paddingTop: 8, paddingBottom: 6 },
  tab: { flex: 1, alignItems: 'center', minHeight: 56, gap: 3 },
  tabPill: { width: 60, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tabIcon: { width: 24, height: 24 },
  tabText: { fontFamily: F.semi, fontSize: 12, lineHeight: 16, color: C.muted },
})
