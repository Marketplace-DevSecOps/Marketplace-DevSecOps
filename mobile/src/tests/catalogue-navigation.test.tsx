import { renderRouter, screen, testRouter } from 'expo-router/testing-library';
import { userEvent } from '@testing-library/react-native';
import { navigationRoutes } from './helpers/navigationRoutes';
import { fixture } from './helpers/sessionFixture';
import * as serviceModule from '../services';
import * as configuration from '../services/config';

it('opens a public product detail from its accessible catalogue card and returns to the catalogue', async () => {
  const api = serviceModule.createServices(configuration.readApiConfig({ mode: 'mock' }, true));
  jest.spyOn(serviceModule, 'getApiServices').mockReturnValue(api);
  jest.spyOn(configuration, 'configuredServiceMode').mockReturnValue('mock');
  const f = fixture();
  await renderRouter(navigationRoutes(f.service), { initialUrl: '/' });
  expect(screen.getByText('MODE MOCK — DONNÉES FICTIVES')).toBeVisible();
  const first = (await api.products.list()).items[0]!;
  await userEvent.setup().press(screen.getByRole('link', { name: new RegExp(first.title) }));
  expect(screen).toHavePathname('/products/' + first.id);
  expect(screen.getByRole('header', { name: 'Détail du produit' })).toBeVisible();
  expect(f.auth.login).not.toHaveBeenCalled();
  await testRouter.back();
  expect(screen).toHavePathname('/');
  expect(screen.getByRole('link', { name: new RegExp(first.title) })).toBeVisible();
});
