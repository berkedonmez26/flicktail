// A covered tile you rub to reveal. Rubbing fades the cover; past a threshold it clears.
import * as Haptics from 'expo-haptics'
import { Image } from 'expo-image'
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native'

const CLEAR_AT = 360
const GOLD = require('@/assets/images/brand/gold-tile.png')

// The gold "?" tile on its own, for the tiles before the card is signed.
export function GoldTile() {
  return (
    <View style={styles.tile} accessible accessibilityLabel="Hidden tile">
      <Image source={GOLD} style={StyleSheet.absoluteFill} contentFit="fill" accessibilityIgnoresInvertColors />
    </View>
  )
}

export function ScratchTile({
  revealed,
  onReveal,
  onScratching,
  children,
  label,
  selected,
}: {
  revealed: boolean
  onReveal: () => void
  onScratching?: (active: boolean) => void
  children: ReactNode
  label: string
  selected?: boolean
}) {
  const [cover] = useState(() => new Animated.Value(revealed ? 0 : 1))
  const rubbed = useRef(0)
  const last = useRef({ x: 0, y: 0 })
  const lastBuzz = useRef(0)
  const done = useRef(revealed)
  const scratching = useRef(false)
  const setScratching = (on: boolean) => {
    scratching.current = on
    onScratching?.(on)
  }

  useEffect(() => {
    if (revealed && !done.current) {
      done.current = true
      Animated.timing(cover, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== 'web' }).start()
    }
  }, [revealed, cover])

  // If the tile goes away mid-rub, give the page its scrolling back.
  useEffect(
    () => () => {
      if (scratching.current) onScratching?.(false)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const finish = () => {
    if (done.current) return
    done.current = true
    if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    Animated.timing(cover, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== 'web' }).start()
    onReveal()
  }

  const pan = useMemo(
    () =>
      // The handlers read the refs during a gesture, never while rendering.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => !done.current,
        onMoveShouldSetPanResponder: () => !done.current,
        // Once a rub starts, keep it: claim moves before the page does, never hand the touch
        // back, and ask Android to stop the scroll view from taking it.
        onMoveShouldSetPanResponderCapture: () => !done.current,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => {
          last.current = { x: 0, y: 0 }
          setScratching(true)
        },
        onPanResponderMove: (_, g) => {
          // Already revealed: later moves must not bring the cover back or keep buzzing.
          if (done.current) return
          const d = Math.hypot(g.dx - last.current.x, g.dy - last.current.y)
          last.current = { x: g.dx, y: g.dy }
          rubbed.current += d
          cover.setValue(Math.max(0.08, 1 - rubbed.current / CLEAR_AT))
          if (Platform.OS !== 'web' && rubbed.current - lastBuzz.current > 45) {
            lastBuzz.current = rubbed.current
            void Haptics.selectionAsync()
          }
          if (rubbed.current > CLEAR_AT) finish()
        },
        onPanResponderRelease: () => setScratching(false),
        onPanResponderTerminate: () => setScratching(false),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  return (
    <View style={[styles.tile, styles.face, revealed && selected ? styles.selected : null]}>
      <View style={styles.inner}>{children}</View>
      {/* Drawn on top, so the ring never narrows the token face. */}
      {revealed && selected ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ring]} /> : null}
      <Animated.View
        {...pan.panHandlers}
        pointerEvents={revealed ? 'none' : 'auto'}
        style={[StyleSheet.absoluteFill, styles.cover, { opacity: cover }]}
      >
        <Image source={GOLD} style={StyleSheet.absoluteFill} contentFit="fill" accessibilityIgnoresInvertColors />
        <Pressable
          onPress={finish}
          style={styles.tap}
          accessibilityRole="button"
          accessibilityLabel={`Reveal tile ${label}`}
        />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  // Same shape as the gold artwork (300 x 466); never shorter than the token face needs.
  tile: { flex: 1, aspectRatio: 300 / 466, minHeight: 150, borderRadius: 13, overflow: 'hidden' },
  face: { backgroundColor: '#FFFDF1' },
  selected: { backgroundColor: '#FFF9DB' },
  ring: { borderRadius: 13, borderWidth: 3, borderColor: '#FFCE43' },
  inner: { flex: 1, padding: 4, alignItems: 'center', justifyContent: 'center' },
  cover: { alignItems: 'center' },
  tap: { position: 'absolute', bottom: 0, minHeight: 48, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
})
