import { getMockContext } from 'expo-router/testing-library';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from '../../features/auth/SessionProvider';
import { RootNavigator } from '../../navigation/RootNavigator';
import type { SessionService } from '../../services/session';
import type { RealtimeManager } from '../../services/realtime/realtimeManager';

export function navigationRoutes(service: SessionService, realtimeManager?: RealtimeManager) {
  const context = getMockContext('./app');
  // SDK 58's appDir+overrides helper drops extensions, including on +native-intent.
  // Its in-memory context restores module suffixes, matching Metro's special-file filtering.
  const modules = Object.fromEntries(context.keys().map((key) => [
    key.replace(/^\.\//, '').replace(/\.[tj]sx?$/, ''), context(key),
  ]));
  return { ...modules,
    _layout: () => <SafeAreaProvider><SessionProvider service={service} realtimeManager={realtimeManager}><RootNavigator /></SessionProvider></SafeAreaProvider>,
  };
}
