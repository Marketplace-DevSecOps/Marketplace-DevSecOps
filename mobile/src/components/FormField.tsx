import { forwardRef, useId, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { AppText } from './AppText';
import { theme } from '../theme/theme';

type Props = TextInputProps & { label: string; error?: string; hint?: string };
export const FormField = forwardRef<ComponentRef<typeof TextInput>, Props>(function FormField({ label, error, hint, style, ...props }, ref) {
  const id = useId();
  return (
    <View style={styles.field}>
      <AppText variant="label" nativeID={id + '-label'}>{label}</AppText>
      <TextInput allowFontScaling placeholderTextColor={theme.colors.muted} {...props} ref={ref}
        accessibilityLabel={error ? label + '. Erreur : ' + error : label}
        accessibilityHint={error ?? hint}
        accessibilityLabelledBy={error ? [id + '-label', id + '-error'] : id + '-label'}
        style={[styles.input, style, error ? styles.invalid : null]} />
      {hint ? <AppText style={styles.hint}>{hint}</AppText> : null}
      {error ? <AppText nativeID={id + '-error'} accessibilityRole="alert"
        accessibilityLiveRegion="polite" style={styles.error}>{error}</AppText> : null}
    </View>
  );
});
const styles = StyleSheet.create({
  field: { gap: 6 },
  input: { minHeight: 48, padding: 12, fontSize: 16, color: theme.colors.text,
    backgroundColor: theme.colors.surface, borderColor: theme.colors.inputBorder, borderWidth: 1, borderRadius: 10 },
  invalid: { borderColor: theme.colors.danger },
  error: { color: theme.colors.danger }, hint: { color: theme.colors.muted },
});
