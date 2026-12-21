import { forwardRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, type PressableProps } from 'react-native';
import { theme } from '../theme/theme';
import { AppText } from './AppText';

type Props = Omit<PressableProps, 'children' | 'style'> & {
  label: string;
  variant?: 'primary' | 'secondary';
};

export const ActionButton = forwardRef<ComponentRef<typeof Pressable>, Props>(function ActionButton(
  { label, variant = 'primary', disabled, accessibilityState, ...props }, ref,
) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...props}
      disabled={disabled}
      onFocus={event => { setFocused(true); props.onFocus?.(event); }}
      onBlur={event => { setFocused(false); props.onBlur?.(event); }}
      accessibilityState={{ ...accessibilityState, disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.base, styles[variant], accessibilityState?.checked === true && styles.checked, pressed && (variant === 'primary' ? styles.pressed : styles.secondaryPressed), focused && styles.focus, disabled && styles.dimmed,
      ]}
    >
      <AppText variant="label" style={variant === 'primary' ? styles.primaryText : styles.secondaryText}>
        {label}
      </AppText>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  base: {
    minHeight: 52, minWidth: 48, paddingVertical: 12, paddingHorizontal: theme.space.md,
    borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  primary: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  secondary: { backgroundColor: theme.colors.surface, borderColor: theme.colors.inputBorder },
  primaryText: { color: theme.colors.onPrimary, textAlign: 'center' },
  secondaryText: { color: theme.colors.text, textAlign: 'center' },
  checked: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentSurface },
  pressed: { backgroundColor: theme.colors.pressed },
  secondaryPressed: { backgroundColor: theme.colors.accentSurface },
  focus: { outlineWidth: 2, outlineColor: theme.colors.accent, outlineOffset: 2 },
  dimmed: { opacity: 0.65 },
});
