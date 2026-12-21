import { forwardRef, useId, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { AppText } from './AppText';
import { theme } from '../theme/theme';
import { useFontsReady } from '../theme/FontsProvider';
import { IconButton } from './IconButton';

type Props = TextInputProps & { label: string; error?: string; hint?: string };
export const FormField = forwardRef<ComponentRef<typeof TextInput>, Props>(function FormField({ label, error, hint, style, ...props }, ref) {
  const id = useId();
  const fonts = useFontsReady();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.field}>
      <AppText variant="label" nativeID={id + '-label'}>{label}</AppText>
      <View style={styles.inputRow}><TextInput allowFontScaling placeholderTextColor={theme.colors.muted} {...props} ref={ref}
        secureTextEntry={props.secureTextEntry && !revealed}
        onFocus={(event) => { setFocused(true); props.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
        accessibilityLabel={error ? label + '. Erreur : ' + error : label}
        accessibilityHint={error ?? hint}
        accessibilityLabelledBy={error ? [id + '-label', id + '-error'] : id + '-label'}
        style={[styles.input, { fontFamily: fonts ? 'DMSans400' : theme.fonts.bodyFallback }, style,
          props.secureTextEntry && { paddingRight: 60 }, focused && styles.focus, error ? styles.invalid : null]} />
      {props.secureTextEntry ? <View style={styles.reveal}><IconButton icon={revealed ? 'close' : 'eye'}
        label={(revealed ? 'Masquer ' : 'Afficher ') + label.toLowerCase()} disabled={props.editable === false}
        onPress={() => setRevealed(value => !value)} /></View> : null}</View>
      {hint ? <AppText style={styles.hint}>{hint}</AppText> : null}
      {error ? <AppText nativeID={id + '-error'} accessibilityRole="alert"
        accessibilityLiveRegion="polite" style={styles.error}>{error}</AppText> : null}
    </View>
  );
});
const styles = StyleSheet.create({
  field: { gap: 6 },
  inputRow: { position: 'relative' }, reveal: { position: 'absolute', right: 2, top: 2 },
  input: { width: '100%', minHeight: 52, padding: 12, fontSize: 16, lineHeight: 24, color: theme.colors.text,
    backgroundColor: theme.colors.surface, borderColor: theme.colors.inputBorder, borderWidth: 1, borderRadius: 8 },
  focus: { borderColor: theme.colors.accent, borderWidth: 2, padding: 11 },
  invalid: { borderColor: theme.colors.danger },
  error: { color: theme.colors.danger }, hint: { color: theme.colors.muted },
});
