import * as Linking from 'expo-linking';
import { resolveIncomingLink } from '../src/navigation/incomingLinks';

export function redirectSystemPath({ path }: { path: string | null; initial: boolean }): string {
  try {
    const metroBase = __DEV__ && typeof path === 'string' && /^exps?:\/\//.test(path) ? Linking.createURL('/') : undefined;
    return resolveIncomingLink(path, { metroBase });
  } catch { return '/invalid-link'; }
}
