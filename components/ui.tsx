// Flicktail design system: colors, type, and the shared pieces every screen is built from.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { ComponentProps, ReactNode, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { floorCents, usd } from '@/lib/format'
import { formatError } from '@/utils/format-error'

// Color roles from the design. The older names (bg, card, ink, …) stay so every screen keeps working.
export const C = {
  forest: '#083F35', // brand, launcher icon
  spark: '#FFBF21', // sparkles, gold accents
  ink: '#102F29', // text
  safe: '#105746', // savings, locking, primary buttons
  mint: '#DEF1E7', // success and info boxes, savings selection
  play: '#FFCA42', // reveal and purchase buttons
  cream: '#FFF3C9', // house money cards
  goldInk: '#4C3303', // text on gold and cream
  gain: '#10734C',
  loss: '#B53739',
  paper: '#F8F9F4', // screen background
  surface: '#FFFFFF',
  muted: '#526B64',
  stroke: '#DCE4DB',
  // older names, mapped onto the roles above
  bg: '#F8F9F4',
  card: '#FFFFFF',
  mute: '#526B64',
  line: '#DCE4DB',
  gold: '#A46000', // gold text on light backgrounds
  goldSoft: '#FFF3C9',
  green: '#10734C',
  greenSoft: '#DEF1E7',
  red: '#B53739',
  redSoft: '#FCEEE6',
  blue: '#105746', // links are forest green
  disabled: '#E8EDE7',
  disabledText: '#687871',
  playEdge: '#E0A21B',
  creamEdge: '#F1D98E',
}

// Fonts are loaded in app/_layout.tsx. With custom fonts the weight comes from the family name,
// so never combine these with fontWeight.
export const F = {
  display: 'Fraunces_700Bold', // wordmark, page titles, headline
  displayItalic: 'Fraunces_700Bold_Italic', // only the Weekly Draw ticket
  regular: 'DMSans_400Regular',
  body: 'DMSans_500Medium', // body, detail
  semi: 'DMSans_600SemiBold', // captions, labels
  bold: 'DMSans_700Bold', // sections, buttons, balances
}

// One icon set for the whole app.
export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name']
export function Icon({ name, size = 20, color = C.ink }: { name: IconName; size?: number; color?: string }) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />
}

type Tone = 'gold' | 'green' | 'red' | 'forest'
// The kit's card gradients (tokens.json: savings, house).
const FOREST_GRADIENT = 'linear-gradient(135deg, #0C493E 0%, #15634D 100%)'
const GOLD_GRADIENT = 'linear-gradient(135deg, #FFF3C9 0%, #FFE49C 100%)'

export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: Tone }) {
  const toneStyle =
    tone === 'gold'
      ? { backgroundColor: C.cream, borderColor: C.creamEdge, backgroundImage: GOLD_GRADIENT }
      : tone === 'green'
        ? { backgroundColor: C.mint, borderColor: '#C3E3D1' }
        : tone === 'red'
          ? { backgroundColor: C.redSoft, borderColor: '#F2CFBE' }
          : tone === 'forest'
            ? { backgroundColor: C.safe, borderColor: C.safe, backgroundImage: FOREST_GRADIENT }
            : null
  return <View style={[s.card, toneStyle, style]}>{children}</View>
}

// Fraunces headline (the opening line on the connect screen).
export function Headline({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.headline, style]}>{children}</Text>
}

// Page title, Fraunces 30.
export function H1({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.h1, style]}>{children}</Text>
}

// Section title, DM Sans 18 bold.
export function H2({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.h2, style]}>{children}</Text>
}

export function Label({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.label, style]}>{children}</Text>
}

// Balance, DM Sans bold 40 with tabular numerals.
export function Big({ children, color, size = 40 }: { children: ReactNode; color?: string; size?: number }) {
  return <Text style={[s.big, { fontSize: size, lineHeight: Math.round(size * 1.15) }, color ? { color } : null]}>{children}</Text>
}

export function Body({ children, style, selectable }: { children: ReactNode; style?: StyleProp<TextStyle>; selectable?: boolean }) {
  return (
    <Text style={[s.body, style]} selectable={selectable}>
      {children}
    </Text>
  )
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.muted, style]}>{children}</Text>
}

// Bold inline text inside Body or Muted.
export function B({ children, color }: { children: ReactNode; color?: string }) {
  return <Text style={{ fontFamily: F.bold, color }}>{children}</Text>
}

export function Caption({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.caption, style]}>{children}</Text>
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.row, style]}>{children}</View>
}

export function Pill({ children, tone }: { children: ReactNode; tone?: 'gold' | 'green' | 'red' | 'blue' | 'plain' }) {
  const look =
    tone === 'gold'
      ? { borderColor: '#C18B28', color: C.goldInk, bg: '#FFF8E1' }
      : tone === 'green'
        ? { borderColor: '#C3E3D1', color: C.gain, bg: C.mint }
        : tone === 'red'
          ? { borderColor: '#F2CFBE', color: C.loss, bg: C.redSoft }
          : tone === 'blue'
            ? { borderColor: C.stroke, color: C.safe, bg: C.surface }
            : { borderColor: '#E3E9E2', color: C.ink, bg: '#EEF2EC' }
  return (
    <View style={[s.pill, { borderColor: look.borderColor, backgroundColor: look.bg }]}>
      <Text style={[s.pillText, { color: look.color }]}>{children}</Text>
    </View>
  )
}

export function Link({ url, children }: { url: string; children: ReactNode }) {
  return (
    <Text style={s.link} onPress={() => void Linking.openURL(url)}>
      {children}
    </Text>
  )
}

// Solid green for savings and locking, outlined for secondary actions, gold for reveal and
// purchase. Disabled buttons turn grey and keep saying what unlocks them. 52 dp high.
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  style,
  icon,
}: {
  title: string
  onPress: () => unknown
  kind?: 'primary' | 'ghost' | 'gold'
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  icon?: IconName
}) {
  const textColor = disabled ? C.disabledText : kind === 'ghost' ? C.safe : kind === 'gold' ? C.goldInk : '#FFFFFF'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => void onPress()}
      style={({ pressed }) => [
        s.btn,
        kind === 'ghost' ? s.btnGhost : kind === 'gold' ? (disabled ? s.btnGoldOff : s.btnGold) : null,
        disabled ? s.btnDisabled : null,
        pressed ? { opacity: 0.85, transform: [{ scale: 0.99 }] } : null,
        style,
      ]}
    >
      <Row style={{ gap: 8, justifyContent: 'center' }}>
        {icon ? <Icon name={icon} size={19} color={textColor} /> : null}
        <Text style={[s.btnText, { color: textColor }]} numberOfLines={2}>
          {title}
        </Text>
      </Row>
    </Pressable>
  )
}

// Amount chip, 48 dp high. Gold selection for play, green for the savings sheet.
export function Chip({
  label,
  selected,
  onPress,
  disabled,
  tone = 'gold',
  style,
}: {
  label: string
  selected?: boolean
  onPress: () => void
  disabled?: boolean
  tone?: 'gold' | 'green'
  style?: StyleProp<ViewStyle>
}) {
  const on = selected && !disabled
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        s.chip,
        on ? (tone === 'gold' ? { backgroundColor: '#FFE49B', borderColor: '#AA7000' } : { backgroundColor: C.mint, borderColor: C.safe }) : null,
        disabled ? { backgroundColor: C.disabled, borderColor: '#CCD9CE' } : null,
        style,
      ]}
    >
      <Text
        style={[
          s.chipText,
          on ? { color: tone === 'gold' ? C.goldInk : C.safe } : null,
          disabled ? { color: C.disabledText } : null,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  )
}

// A soft box: success, info, warning or error.
export function Notice({ children, tone = 'green', style }: { children: ReactNode; tone?: 'green' | 'red' | 'gold'; style?: StyleProp<ViewStyle> }) {
  const bg = tone === 'red' ? '#FFF0ED' : tone === 'gold' ? C.cream : C.mint
  // Green notices read borderless: the border matches the fill.
  const border = tone === 'red' ? '#F4C6C0' : tone === 'gold' ? C.creamEdge : C.mint
  return <View style={[s.notice, { backgroundColor: bg, borderColor: border }, style]}>{children}</View>
}

export type Status = { tone: 'ok' | 'error' | 'info'; text: string; url?: string } | null

export function StatusLine({ status }: { status: Status }) {
  if (!status) return null
  if (status.tone === 'info') {
    return (
      <Row style={{ gap: 8, marginTop: 8 }}>
        <ActivityIndicator size="small" color={C.safe} />
        <Text style={[s.muted, { flex: 1 }]}>{status.text}</Text>
      </Row>
    )
  }
  const ok = status.tone === 'ok'
  return (
    <Notice tone={ok ? 'green' : 'red'} style={{ marginTop: 8 }}>
      <Text style={[s.body, { color: ok ? C.safe : C.loss }]}>
        {status.text}
        {status.url ? (
          <>
            {' '}
            <Text style={s.linkStrong} onPress={() => void Linking.openURL(status.url as string)}>
              View on Solscan ↗
            </Text>
          </>
        ) : null}
      </Text>
    </Notice>
  )
}

// Runs an async action with a busy flag and a status line.
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)
  async function act(working: string, fn: () => Promise<Status | void>) {
    if (busy) return
    setBusy(true)
    setStatus({ tone: 'info', text: working })
    try {
      setStatus((await fn()) ?? null)
    } catch (e) {
      setStatus({ tone: 'error', text: formatError(e) })
    } finally {
      setBusy(false)
    }
  }
  return { busy, status, setStatus, act }
}

// What a status line should say while a money transaction is in flight (on any screen).
export function liveStatus(status: Status, pending: null | 'wallet' | 'confirming'): Status {
  if (pending === 'confirming') return { tone: 'info', text: 'Confirming on Solana… this can take up to a minute.' }
  if (pending === 'wallet' && status?.tone !== 'info') return { tone: 'info', text: 'Waiting for your wallet…' }
  return status
}

export function Busy({ label }: { label?: string }) {
  return (
    <Row style={{ gap: 10 }}>
      <ActivityIndicator color={C.safe} />
      {label ? <Muted>{label}</Muted> : null}
    </Row>
  )
}

// Round close button for sheets.
export function CloseButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onPress} style={s.close} hitSlop={8}>
      <Icon name="close" size={20} color={C.ink} />
    </Pressable>
  )
}

// Bottom sheet with 28 dp top corners, a handle and a title row.
export function Sheet({
  visible,
  title,
  onClose,
  children,
  atTop,
}: {
  visible: boolean
  title: string
  onClose: () => void
  children: ReactNode
  atTop?: boolean
}) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[s.sheetWrap, atTop ? { justifyContent: 'flex-start' } : null]}>
        <Pressable style={[StyleSheet.absoluteFill, s.backdrop]} onPress={onClose} />
        <View style={[s.sheet, atTop ? [s.sheetTop, { paddingTop: insets.top + 16 }] : { paddingBottom: insets.bottom + 20 }]}>
          {!atTop ? <View style={s.handle} /> : null}
          <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={s.sheetTitle}>{title}</Text>
            <CloseButton onPress={onClose} />
          </Row>
          {children}
        </View>
      </View>
    </Modal>
  )
}

export function AmountSheet({
  visible,
  title,
  note,
  max,
  maxLabel,
  presets,
  confirmLabel,
  onCancel,
  onConfirm,
  allowAll,
  disabled,
}: {
  visible: boolean
  title: string
  note?: string
  max: number
  maxLabel: string
  presets: number[]
  confirmLabel: (usd: number | 'all') => string
  onCancel: () => void
  onConfirm: (usd: number | 'all') => void
  allowAll?: boolean
  disabled?: boolean
}) {
  const [text, setText] = useState('')
  const [all, setAll] = useState(false)
  // On Android the sheet is drawn edge to edge and the keyboard would cover it,
  // so while the amount field has focus the sheet moves to the top of the screen.
  const [typing, setTyping] = useState(false)
  const atTop = typing && Platform.OS !== 'web'
  const cancel = () => {
    setTyping(false)
    onCancel()
  }
  // "0,25" and "0.25" both work.
  const value = all ? max : Number(text.trim().replace(',', '.'))
  const valid = all ? max > 0 : Number.isFinite(value) && value > 0 && value <= max + 1e-9
  const tooMuch = !all && Number.isFinite(value) && value > max + 1e-9
  const confirmTitle = valid
    ? confirmLabel(all ? 'all' : value)
    : tooMuch
      ? `More than available (max ${usd(floorCents(max))})`
      : 'Enter an amount'
  const shown = presets.filter((p) => p <= max + 1e-9)
  return (
    <Sheet visible={visible} title={title} onClose={cancel} atTop={atTop}>
      <Row style={{ justifyContent: 'center', marginTop: 4 }}>
        <Text style={s.amountDollar}>$</Text>
        <TextInput
          value={all ? floorCents(max).toFixed(2) : text}
          onChangeText={(t) => {
            setAll(false)
            setText(t)
          }}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={C.stroke}
          style={s.input}
          accessibilityLabel="Amount in US dollars"
        />
      </Row>
      <Row style={{ gap: 6, marginTop: 12 }}>
        {shown.map((p) => (
          <Chip
            key={p}
            tone="green"
            label={`$${p}`}
            selected={!all && Number(text.replace(',', '.')) === p}
            onPress={() => {
              setAll(false)
              setText(String(p))
            }}
            style={{ flex: 1 }}
          />
        ))}
        {allowAll ? <Chip tone="green" label="All" selected={all} onPress={() => setAll(true)} style={{ flex: 1 }} /> : null}
      </Row>
      <Muted style={{ marginTop: 10 }}>{maxLabel}</Muted>
      {note ? (
        <Notice style={{ marginTop: 12, borderColor: C.mint }}>
          <Body style={{ color: C.safe }}>{note}</Body>
        </Notice>
      ) : null}
      <Button
        title={confirmTitle}
        disabled={!valid || disabled}
        onPress={() => {
          onConfirm(all ? 'all' : value)
          setText('')
          setAll(false)
          setTyping(false)
        }}
        style={{ marginTop: 16 }}
      />
    </Sheet>
  )
}

export const isWeb = Platform.OS === 'web'

const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderColor: C.stroke, borderWidth: 1, borderRadius: 22, padding: 16 },
  headline: { fontFamily: F.display, fontSize: 36, lineHeight: 39, color: C.ink, letterSpacing: -0.8 },
  h1: { fontFamily: F.display, fontSize: 30, lineHeight: 34, color: C.ink, letterSpacing: -0.6 },
  h2: { fontFamily: F.bold, fontSize: 18, lineHeight: 24, color: C.ink },
  label: { fontFamily: F.semi, fontSize: 15, lineHeight: 20, color: C.ink, marginBottom: 2 },
  big: { fontFamily: F.bold, color: C.ink, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: C.ink },
  muted: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.muted },
  caption: { fontFamily: F.semi, fontSize: 12, lineHeight: 16, color: C.muted },
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' },
  pillText: { fontFamily: F.bold, fontSize: 12, lineHeight: 15 },
  link: { fontFamily: F.semi, color: C.safe, textDecorationLine: 'underline' },
  linkStrong: { fontFamily: F.bold, color: C.safe },
  btn: {
    minHeight: 52,
    backgroundColor: C.safe,
    borderRadius: 15,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhost: { backgroundColor: C.surface, borderWidth: 1.5, borderColor: '#C9D6CC' },
  btnGold: {
    backgroundColor: C.play,
    backgroundImage: 'linear-gradient(180deg, #FFDA61 0%, #FFC031 100%)',
    borderWidth: 1,
    borderColor: '#E6A423',
    borderBottomWidth: 3,
    borderBottomColor: '#B8740A',
  },
  // A disabled gold button keeps the plain grey disabled look (same box as before).
  btnGoldOff: { borderBottomWidth: 3 },
  btnDisabled: { backgroundColor: C.disabled, borderColor: C.disabled, borderWidth: 0 },
  btnText: { fontFamily: F.bold, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  chip: {
    minHeight: 48,
    minWidth: 56,
    paddingHorizontal: 12,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: C.stroke,
    backgroundColor: C.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontFamily: F.bold, fontSize: 17, lineHeight: 22, color: C.ink },
  notice: { borderRadius: 13, borderWidth: 1, paddingVertical: 11, paddingHorizontal: 14 },
  close: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#EEF2EC', alignItems: 'center', justifyContent: 'center' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(16,47,41,0.45)' },
  sheet: { backgroundColor: '#FDFDFB', paddingHorizontal: 20, paddingTop: 10, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  sheetTop: { borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, paddingBottom: 20 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.stroke, marginBottom: 12 },
  sheetTitle: { fontFamily: F.display, fontSize: 26, lineHeight: 30, color: C.ink, letterSpacing: -0.5, flex: 1 },
  amountDollar: { fontFamily: F.bold, fontSize: 40, color: C.ink },
  input: {
    fontFamily: F.bold,
    fontSize: 40,
    color: C.ink,
    paddingVertical: 4,
    minWidth: 80,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
})
