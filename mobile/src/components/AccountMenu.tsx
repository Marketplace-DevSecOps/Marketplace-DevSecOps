import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOptionalSession } from '../features/auth/SessionProvider';
import { IconButton } from './IconButton';
import { ActionLink } from './ActionLink';
import { LogoutButton } from './LogoutButton';
import { AppText } from './AppText';
import { theme } from '../theme/theme';
export function AccountMenu() {
  const session = useOptionalSession();
  const [open, setOpen] = useState(false);
  if (!session?.state.user || !['authenticated', 'refreshing'].includes(session.state.status)) return null;
  return <><IconButton icon="profile" label="Options du compte" onPress={() => setOpen(true)} />
    <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <View style={styles.scrim}><SafeAreaView style={styles.sheet} edges={['bottom','left','right']} accessibilityViewIsModal>
        <View style={styles.header}><AppText variant="section" style={{ flex: 1 }}>Votre compte</AppText><IconButton icon="close" label="Fermer les options du compte" onPress={() => setOpen(false)} /></View>
        <ActionLink href="/profile" label="Mon profil" onNavigate={() => setOpen(false)} />
        <LogoutButton />
      </SafeAreaView></View>
    </Modal></>;
}
const styles = StyleSheet.create({ scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: theme.colors.scrim },
  sheet: { padding: 16, gap: 24, backgroundColor: theme.colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } });
