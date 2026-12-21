import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from '../src/features/auth/SessionProvider';
import { RootNavigator } from '../src/navigation/RootNavigator';
import { AssistantProvider } from '../src/components/AssistantWidget';
import { FontsProvider } from '../src/theme/FontsProvider';
import { BottomNavigation } from '../src/navigation/BottomNavigation';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <FontsProvider><SessionProvider><AssistantProvider>
        <StatusBar style="dark" />
        <RootNavigator />
        <BottomNavigation />
      </AssistantProvider></SessionProvider></FontsProvider>
    </SafeAreaProvider>
  );
}
