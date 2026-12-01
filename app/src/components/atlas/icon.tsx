import Feather from '@expo/vector-icons/Feather';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

export type AtlasIconName =
  | 'macros'
  | 'exercises'
  | 'mic'
  | 'send'
  | 'close'
  | 'check'
  | 'chevron'
  | 'chevronLeft'
  | 'calendar'
  | 'info'
  | 'signOut'
  | 'profile';

const featherNames = {
  macros: 'pie-chart',
  mic: 'mic',
  send: 'arrow-up',
  close: 'x',
  check: 'check',
  chevron: 'chevron-right',
  chevronLeft: 'chevron-left',
  calendar: 'calendar',
  info: 'info',
  signOut: 'log-out',
  profile: 'user',
} as const;

type Props = { name: AtlasIconName; size?: number; color: string };

export function AtlasIcon({ name, size = 24, color }: Props) {
  if (name === 'exercises') {
    return <MaterialIcons name="fitness-center" size={size} color={color} />;
  }
  return <Feather name={featherNames[name]} size={size} color={color} />;
}
