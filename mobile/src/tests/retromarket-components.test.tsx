import { Text } from 'react-native';
import { Slot } from 'expo-router';
import { renderRouter, screen, testRouter } from 'expo-router/testing-library';
import { act, fireEvent, render, userEvent } from '@testing-library/react-native';
import * as Font from 'expo-font';

jest.mock('expo-font', () => ({ loadAsync: jest.fn() }));
import { SessionProvider } from '../features/auth/SessionProvider';
import { AccountMenu } from '../components/AccountMenu';
import { ActionButton } from '../components/ActionButton';
import { IconButton } from '../components/IconButton';
import { BottomNavigation } from '../navigation/BottomNavigation';
import { FontsProvider, useFontsReady } from '../theme/FontsProvider';
import { formatMAD } from '../theme/format';
import { fixture, LOGIN_A } from './helpers/sessionFixture';

// Reference implementation kept only to prove the linear formatter returns identical output.
const referenceGrouping = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

describe('formatMAD grouping', () => {
  it.each(['0', '12', '123', '1234', '12345', '123456', '1234567', '12345678', '123456789', '1000000000000', '', 'a123', 'a1234', '-1234', '_123456', '12a3456', '1 234', '12,3456'])(
    'matches the historical grouping for %j', value => {
      expect(formatMAD(value + '.50')).toBe(referenceGrouping(value) + ',50 MAD');
    });
  it('defaults to two decimals and handles a long integer part quickly', () => {
    expect(formatMAD('1234')).toBe('1\u202f234,00 MAD');
    const digits = '9'.repeat(20000);
    const expected = referenceGrouping(digits) + ',00 MAD';
    const started = Date.now();
    const actual = formatMAD(digits + '.00');
    expect(Date.now() - started).toBeLessThan(500);
    expect(actual).toBe(expected);
  });
});

describe('IconButton and ActionButton', () => {
  it('forwards press, focus and blur events and reports the disabled state', async () => {
    const onPress = jest.fn(); const onFocus = jest.fn(); const onBlur = jest.fn();
    const screenApi = await render(<IconButton icon="close" label="Fermer" onPress={onPress} onFocus={onFocus} onBlur={onBlur} />);
    const button = screenApi.getByRole('button', { name: 'Fermer' });
    await fireEvent(button, 'focus', {});
    expect(onFocus).toHaveBeenCalledTimes(1);
    await fireEvent(button, 'blur', {});
    expect(onBlur).toHaveBeenCalledTimes(1);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(button).toHaveProp('accessibilityState', { disabled: false });
  });
  it('marks a disabled icon button and ignores its press', async () => {
    const onPress = jest.fn();
    const screenApi = await render(<IconButton icon="close" label="Fermer" disabled onPress={onPress} />);
    const button = screenApi.getByRole('button', { name: 'Fermer' });
    expect(button).toHaveProp('accessibilityState', { disabled: true });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
  it('keeps the checked, secondary and disabled states of an action button and forwards focus events', async () => {
    const onPress = jest.fn(); const onFocus = jest.fn(); const onBlur = jest.fn();
    const screenApi = await render(<>
      <ActionButton label="Choisir" variant="secondary" accessibilityState={{ checked: true }} onPress={onPress} onFocus={onFocus} onBlur={onBlur} />
      <ActionButton label="Indisponible" disabled onPress={onPress} />
    </>);
    const choose = screenApi.getByRole('button', { name: 'Choisir' });
    await fireEvent(choose, 'focus', {});
    await fireEvent(choose, 'blur', {});
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(choose).toHaveProp('accessibilityState', { checked: true, disabled: false });
    await fireEvent.press(choose);
    expect(onPress).toHaveBeenCalledTimes(1);
    const unavailable = screenApi.getByRole('button', { name: 'Indisponible' });
    expect(unavailable).toHaveProp('accessibilityState', { disabled: true });
    await fireEvent.press(unavailable);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('FontsProvider', () => {
  function Probe() { return <Text>{useFontsReady() ? 'polices pretes' : 'polices en attente'}</Text>; }
  it('becomes ready once the local fonts are loaded', async () => {
    jest.mocked(Font.loadAsync).mockResolvedValue(undefined);
    const screenApi = await render(<FontsProvider><Probe /></FontsProvider>);
    expect(await screenApi.findByText('polices pretes')).toBeVisible();
    expect(Font.loadAsync).toHaveBeenCalledWith(expect.objectContaining({ Fraunces700: expect.anything(), DMSans400: expect.anything() }));
    expect(screenApi.queryByText(/Polices locales indisponibles/)).toBeNull();
  });
  it('announces the system font fallback when the local fonts fail to load', async () => {
    jest.mocked(Font.loadAsync).mockRejectedValue(new Error('font failure'));
    const screenApi = await render(<FontsProvider><Probe /></FontsProvider>);
    expect(await screenApi.findByText(/Polices locales indisponibles/)).toBeVisible();
    expect(screenApi.getByText('polices en attente')).toBeVisible();
  });
  it('does not update after unmount', async () => {
    let resolve!: () => void;
    jest.mocked(Font.loadAsync).mockReturnValue(new Promise<void>(done => { resolve = done; }));
    const screenApi = await render(<FontsProvider><Probe /></FontsProvider>);
    await screenApi.unmount();
    await act(async () => { resolve(); });
    expect(Font.loadAsync).toHaveBeenCalledTimes(1);
  });
});

function shell(service: ReturnType<typeof fixture>['service']) {
  return {
    _layout: () => <SessionProvider service={service}><Slot /><AccountMenu /><BottomNavigation /></SessionProvider>,
    index: () => <Text>Accueil</Text>,
    'conversations/index': () => <Text>Messages</Text>,
    profile: () => <Text>Profil prive</Text>,
    login: () => <Text>Connexion</Text>,
    register: () => <Text>Inscription</Text>,
  };
}

describe('BottomNavigation', () => {
  it('sends an anonymous visitor to the login before a private tab and keeps Explorer public', async () => {
    const f = fixture();
    await renderRouter(shell(f.service), { initialUrl: '/' });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map(tab => tab.props.accessibilityLabel)).toEqual(['Explorer', 'Messages', 'Profil']);
    expect(screen.getByRole('tab', { name: 'Explorer' })).toHaveProp('accessibilityState', { selected: true });
    expect(screen.getByRole('tab', { name: 'Messages' })).toHaveProp('accessibilityState', { selected: false });
    await fireEvent.press(screen.getByRole('tab', { name: 'Explorer' }));
    expect(screen).toHavePathname('/');
    await fireEvent.press(screen.getByRole('tab', { name: 'Messages' }));
    expect(screen).toHavePathname('/login');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });
  it('opens the private tabs for a validated session', async () => {
    const f = fixture();
    await f.service.login(LOGIN_A);
    await renderRouter(shell(f.service), { initialUrl: '/' });
    await fireEvent.press(screen.getByRole('tab', { name: 'Profil' }));
    expect(screen).toHavePathname('/profile');
    expect(screen.getByRole('tab', { name: 'Profil' })).toHaveProp('accessibilityState', { selected: true });
    await fireEvent.press(screen.getByRole('tab', { name: 'Messages' }));
    expect(screen).toHavePathname('/conversations');
    await fireEvent.press(screen.getByRole('tab', { name: 'Explorer' }));
    expect(screen).toHavePathname('/');
  });
  it('is hidden outside the three tab destinations', async () => {
    const f = fixture();
    await renderRouter(shell(f.service), { initialUrl: '/register' });
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    await act(async () => { testRouter.navigate('/'); });
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });
});

describe('AccountMenu', () => {
  it('is absent for an anonymous visitor', async () => {
    const f = fixture();
    await renderRouter(shell(f.service), { initialUrl: '/' });
    expect(screen.queryByRole('button', { name: 'Options du compte' })).toBeNull();
  });
  it('opens, closes and navigates to the profile for a validated session', async () => {
    const f = fixture();
    await f.service.login(LOGIN_A);
    await renderRouter(shell(f.service), { initialUrl: '/' });
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Options du compte' }));
    expect(screen.getByText('Votre compte')).toBeVisible();
    await user.press(screen.getByRole('button', { name: 'Fermer les options du compte' }));
    expect(screen.queryByText('Votre compte')).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Options du compte' }));
    await user.press(screen.getByRole('link', { name: 'Mon profil' }));
    expect(screen).toHavePathname('/profile');
    expect(screen.queryByText('Votre compte')).toBeNull();
  });
  it('signs out from the menu', async () => {
    const f = fixture();
    await f.service.login(LOGIN_A);
    await renderRouter(shell(f.service), { initialUrl: '/' });
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Options du compte' }));
    await user.press(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(f.auth.logout).toHaveBeenCalledTimes(1);
  });
});
