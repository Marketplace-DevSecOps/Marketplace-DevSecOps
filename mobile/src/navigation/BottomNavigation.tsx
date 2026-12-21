import { router, usePathname } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { Icon, type IconName } from '../components/Icon';
import { useOptionalSession } from '../features/auth/SessionProvider';
import { loginHref, routeHref } from './destinations';
import { theme } from '../theme/theme';

const tabs = [{ path: '/', label: 'Explorer', icon: 'explore' }, { path: '/conversations', label: 'Messages', icon: 'messages' },
  { path: '/profile', label: 'Profil', icon: 'profile' }] as const;
export function BottomNavigation() {
  const path = usePathname(); const session = useOptionalSession();
  if (!tabs.some(tab => tab.path === path)) return null;
  const authenticated = session?.state.user && ['authenticated', 'refreshing'].includes(session.state.status);
  return <SafeAreaView edges={['bottom','left','right']} style={styles.safe}><View style={styles.row} accessibilityRole="tablist">
    {tabs.map(tab => <Pressable key={tab.path} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: path === tab.path }}
      onPress={() => { if (path !== tab.path) router.navigate(tab.path !== '/' && !authenticated ? loginHref(tab.path) : routeHref({ path: tab.path })); }}
      style={({ pressed }) => [styles.tab, pressed && { backgroundColor: theme.colors.accentSurface }]}>
      <View style={[styles.activeLine, { backgroundColor: path === tab.path ? theme.colors.primary : 'transparent' }]} />
      <Icon name={tab.icon as IconName} color={path === tab.path ? theme.colors.text : theme.colors.muted} />
      <AppText variant="muted" style={path === tab.path ? styles.selected : undefined}>{tab.label}</AppText>
    </Pressable>)}
  </View></SafeAreaView>;
}
const styles = StyleSheet.create({ safe: { backgroundColor: theme.colors.background, borderTopWidth: 1, borderColor: theme.colors.border },
  row: { flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 700 }, tab: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', paddingBottom: 6, gap: 3 },
  activeLine: { height: 3, width: 24, borderRadius: 2, marginBottom: 5 }, selected: { color: theme.colors.text, fontWeight: '700' } });
