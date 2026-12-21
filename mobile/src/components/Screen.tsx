import type { PropsWithChildren, ReactNode, Ref, ComponentRef } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '../theme/theme';
import { ServiceModeNotice } from './ServiceModeNotice';
import { KeyboardPage } from './KeyboardPage';
import { SessionNotice } from './SessionNotice';

export function Screen({ children, fullScreen = false, footer, scrollRef }: PropsWithChildren<{ fullScreen?: boolean; footer?: ReactNode; scrollRef?: Ref<ComponentRef<typeof ScrollView>> }>) {
  const { width } = useWindowDimensions();
  return (
    <SafeAreaView style={styles.safe} edges={fullScreen ? undefined : ['left', 'right', 'bottom']}>
      <KeyboardPage><ScrollView ref={scrollRef} contentContainerStyle={[styles.scroll, { paddingHorizontal: width >= 600 ? 24 : 16 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={styles.content}><ServiceModeNotice /><SessionNotice />{children}</View>
      </ScrollView>{footer ? <ScrollView style={styles.footer} contentContainerStyle={styles.footerContent} keyboardShouldPersistTaps="handled">{footer}</ScrollView> : null}</KeyboardPage>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { flexGrow: 1, padding: theme.space.lg },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: theme.space.lg },
  footerContent: { padding: 16, gap: 8 },
  footer: { maxHeight: '48%', flexGrow: 0, flexShrink: 0, borderTopWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background, width: '100%', maxWidth: 688, alignSelf: 'center', gap: 8 },
});
