import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AssistantWidget } from '../components/AssistantWidget';
import { useOptionalSession } from '../features/auth/SessionProvider';
import { getApiServices } from '../services';
import { assistantHistory } from '../services/assistant';
import { deferred } from './helpers/sessionFixture';

jest.mock('../features/auth/SessionProvider', () => ({ useOptionalSession: jest.fn() }));
jest.mock('../services', () => ({ getApiServices: jest.fn() }));
const session = jest.mocked(useOptionalSession);
const services = jest.mocked(getApiServices);

it('cancels an old account request and clears its draft and answer on account change', async () => {
  const pending = deferred<unknown>();
  const chat = jest.fn().mockReturnValue(pending.promise);
  services.mockReturnValue({ assistant: { chat } } as unknown as ReturnType<typeof getApiServices>);
  session.mockReturnValue({ state: { generation: 1, user: { id: 'A' } } } as ReturnType<typeof useOptionalSession>);
  const view = await render(<AssistantWidget />);
  await fireEvent.press(screen.getByLabelText(/Ouvrir l.assistant/));
  await fireEvent.changeText(screen.getByLabelText(/Question/), 'Question fictive du compte A');
  await fireEvent.press(screen.getByText('Envoyer'));
  await fireEvent.press(screen.getByText('Envoyer'));
  expect(chat).toHaveBeenCalledTimes(1);
  const signal = chat.mock.calls[0]![2].signal as AbortSignal;
  session.mockReturnValue({ state: { generation: 2, user: { id: 'B' } } } as ReturnType<typeof useOptionalSession>);
  await view.rerender(<AssistantWidget />);
  expect(signal.aborted).toBe(true);
  await act(async () => { pending.resolve({ reply: 'Réponse privée de A', products: [], mode: 'provider' }); await pending.promise; });
  await fireEvent.press(screen.getByLabelText(/Ouvrir l.assistant/));
  expect(screen.queryByText('Question fictive du compte A')).toBeNull();
  expect(screen.queryByText('Réponse privée de A')).toBeNull();
  expect(screen.getByLabelText(/Question/)).toHaveDisplayValue('');
});

it('bounds assistant context with the same code-point limits as the shared backend', () => {
  const history = Array.from({ length: 10 }, () => ({ role: 'user' as const, content: 'a'.repeat(2000) }));
  expect(assistantHistory('😀'.repeat(2000), history)).toHaveLength(3);
  expect(assistantHistory('question', [{ role: 'assistant', content: 'x'.repeat(4000) }])).toEqual([]);
});
