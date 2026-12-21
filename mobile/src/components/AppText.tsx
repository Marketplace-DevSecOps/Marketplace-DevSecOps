import { StyleSheet, Text, type TextProps } from 'react-native';
import { theme } from '../theme/theme';
import { useFontsReady } from '../theme/FontsProvider';

type Props = TextProps & { variant?: 'title' | 'section' | 'body' | 'muted' | 'label' | 'price' };

export function AppText({ variant = 'body', style, ...props }: Props) {
  const fonts = useFontsReady();
  const editorial = variant === 'title' || variant === 'section';
  const family = fonts ? (editorial ? 'Fraunces700' : variant === 'label' || variant === 'price' ? 'DMSans700' : variant === 'muted' ? 'DMSans500' : 'DMSans400')
    : editorial ? theme.fonts.editorialFallback : theme.fonts.bodyFallback;
  return (
    <Text
      allowFontScaling
      accessibilityRole={editorial ? 'header' : undefined}
      {...props}
      style={[styles.base, styles[variant], { fontFamily: family }, style]}
    />
  );
}

const styles = StyleSheet.create({
  base: { color: theme.colors.text, fontSize: 16, lineHeight: 24 },
  title: { fontSize: 32, lineHeight: 38, fontWeight: '700' },
  section: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  body: {},
  muted: { color: theme.colors.muted, fontSize: 14, lineHeight: 20 },
  label: { fontWeight: '700' },
  price: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
});
