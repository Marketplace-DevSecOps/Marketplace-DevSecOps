import Svg, { Path } from 'react-native-svg';
import { theme } from '../theme/theme';
export type IconName = 'alert' | 'eye' | 'search' | 'close' | 'filter' | 'explore' | 'messages' | 'profile' | 'assistant' | 'back' | 'next' | 'refresh';
const paths: Record<IconName, string> = {
  alert: 'M12 3L22 21H2ZM12 10V14M12 17V17.1',
  eye: 'M2 12Q12 0 22 12Q12 24 2 12ZM9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12',
  search: 'M21 21L16.5 16.5M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10',
  close: 'M6 6L18 18M18 6L6 18', filter: 'M4 7H20M4 17H20M8 4V10M16 14V20',
  explore: 'M20 4L15 15L4 20L9 9Z', messages: 'M4 4H20V17H10L4 21ZM8 9H16M8 13H13',
  profile: 'M8 7A4 4 0 1 0 16 7A4 4 0 1 0 8 7M4 21V19A8 8 0 0 1 20 19V21',
  assistant: 'M12 3L14.5 9.5L21 12L14.5 14.5L12 21L9.5 14.5L3 12L9.5 9.5Z',
  back: 'M15 5L8 12L15 19', next: 'M9 5L16 12L9 19',
  refresh: 'M20 10A8 8 0 1 0 19 17M20 4V10H14',
};
export function Icon({ name, color = theme.colors.text, size = 24 }: { name: IconName; color?: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden={true}>
    <Path d={paths[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
