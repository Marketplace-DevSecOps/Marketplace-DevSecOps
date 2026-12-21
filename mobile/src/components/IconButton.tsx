import { Pressable, StyleSheet, type PressableProps } from 'react-native';
import { Icon, type IconName } from './Icon';
import { theme } from '../theme/theme';
import { forwardRef, useState, type ComponentRef } from 'react';
export const IconButton = forwardRef<ComponentRef<typeof Pressable>, Omit<PressableProps, 'children' | 'style'> & { icon: IconName; label: string }>(function IconButton({ icon, label, ...props }, ref) {
  const [focused, setFocused] = useState(false);
  return <Pressable {...props} ref={ref} accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ ...props.accessibilityState, disabled: Boolean(props.disabled) }}
    onFocus={event => { setFocused(true); props.onFocus?.(event); }} onBlur={event => { setFocused(false); props.onBlur?.(event); }}
    style={({ pressed }) => [styles.button, pressed && { backgroundColor: theme.colors.accentSurface }, focused && styles.focus]}>
    <Icon name={icon} />
  </Pressable>;
});
const styles = StyleSheet.create({ button: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  focus: { outlineColor: theme.colors.accent, outlineWidth: 2 } });
