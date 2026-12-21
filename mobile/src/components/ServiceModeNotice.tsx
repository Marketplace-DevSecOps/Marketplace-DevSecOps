import { StyleSheet, View } from 'react-native';
import { configuredServiceMode } from '../services/config';
import { AppText } from './AppText';
import { theme } from '../theme/theme';

export function ServiceModeNotice() {
  if (configuredServiceMode() !== 'mock') return null;
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <AppText variant="label">MODE MOCK — DONNÉES FICTIVES</AppText>
      <AppText variant="muted" style={{ color: theme.colors.text }}>Aucune opération n’est envoyée au serveur réel.</AppText>
    </View>
  );
}
const styles = StyleSheet.create({
  notice: { paddingVertical: 8, paddingHorizontal: 12, gap: 0, backgroundColor: theme.colors.saffron, borderRadius: 8 },
});
