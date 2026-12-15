import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular'
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium'
import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans/600SemiBold'
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold'
import { Fraunces_700Bold } from '@expo-google-fonts/fraunces/700Bold'
import { Fraunces_700Bold_Italic } from '@expo-google-fonts/fraunces/700Bold_Italic'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { HouseProvider } from '@/features/house/house-context'

export default function RootLayout() {
  // Fraunces for titles, DM Sans for everything else. Start once they are loaded (or failed).
  const [loaded, failed] = useFonts({
    Fraunces_700Bold,
    Fraunces_700Bold_Italic,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  })
  if (!loaded && !failed) return null
  return (
    <AppProviders>
      <HouseProvider>
        <Stack screenOptions={{ contentStyle: { backgroundColor: '#F8F9F4' } }}>
          <Stack.Screen name="index" options={{ headerShown: false, title: 'Flicktail' }} />
        </Stack>
        <StatusBar style="dark" />
      </HouseProvider>
    </AppProviders>
  )
}
