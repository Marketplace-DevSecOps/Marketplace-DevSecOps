import { useCallback, useEffect, useRef, useState, type PropsWithChildren, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { ActionButton } from './ActionButton';

export function KeyboardPage({ children }: PropsWithChildren) {
  const frame = useRef<ComponentRef<typeof View>>(null); const mounted = useRef(true);
  const [offset, setOffset] = useState(0); const [visible, setVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    mounted.current = true;
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => { mounted.current = false; show.remove(); hide.remove(); };
  }, []);
  const measure = useCallback(() => { frame.current?.measureInWindow((_x, y) => {
    if (mounted.current && Number.isFinite(y)) setOffset(Math.max(0, y));
  }); }, []);
  return <View ref={frame} collapsable={false} onLayout={measure} style={styles.fill}>
    <KeyboardAvoidingView style={styles.fill} keyboardVerticalOffset={offset}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {children}
      {visible ? <ActionButton label="Fermer le clavier" variant="secondary" onPress={Keyboard.dismiss} /> : null}
    </KeyboardAvoidingView>
  </View>;
}
const styles = StyleSheet.create({ fill: { flex: 1, minHeight: 0 } });
