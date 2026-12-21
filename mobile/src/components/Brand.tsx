import { View, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText } from './AppText';
import { theme } from '../theme/theme';
import { useFontsReady } from '../theme/FontsProvider';

// The even-odd silhouette makes the circular hole transparent, not painted paper.
export function BrandMark({ size = 32, monochrome = false }: { size?: number; monochrome?: boolean }) {
  return <Svg width={size} height={size} viewBox="0 0 32 32" aria-hidden={true}>
    <Path fill={monochrome ? theme.colors.text : theme.colors.primary} fillRule="evenodd"
      d="M6 3H21L30 12V20L21 29H6Q2 29 2 25V7Q2 3 6 3ZM26 16A2 2 0 1 0 22 16A2 2 0 1 0 26 16Z" />
    <Path fill={theme.colors.background} fillRule="evenodd"
      d="M7 8H13Q19 8 19 13Q19 16 16 17L21 24H16L12 18H11V24H7ZM11 12V15H13Q15 15 15 13.5Q15 12 13 12Z" />
  </Svg>;
}
export function Brand({ compact = false }: { compact?: boolean }) {
  const fonts = useFontsReady();
  return <View accessible accessibilityLabel="RetroMarket" accessibilityRole="header" style={styles.row}>
    <BrandMark size={compact ? 24 : 32} />
    <AppText accessible={false} style={[styles.word, compact && styles.compact,
      { fontFamily: fonts ? 'Fraunces800' : theme.fonts.editorialFallback }]}>RetroMarket</AppText>
  </View>;
}
const styles = StyleSheet.create({ row: { flexDirection: 'row', gap: 8, alignItems: 'center', flexShrink: 1 },
  word: { flexShrink: 1, fontSize: 26, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6 }, compact: { fontSize: 22, lineHeight: 30 } });
