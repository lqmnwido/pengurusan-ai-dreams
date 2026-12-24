import copy from 'copy-to-clipboard';
import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Models from '../Models';

jest.mock('copy-to-clipboard', () => jest.fn(() => true));
jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner' } }),
}));
jest.mock('~/data-provider/Endpoints/models', () => ({ useModelCatalog: jest.fn() }));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: { testModel: jest.fn() },
}));
const testModel = jest.mocked(dataService.testModel);
function setup() {
  const client = new QueryClient({
    logger: { log: console.log, warn: console.warn, error: jest.fn() },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/ai/testing/playground?endpoint=ollama&model=demo']}>
        <Models testing />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'private text' } });
  fireEvent.click(screen.getByRole('button', { name: 'com_ai_test_model' }));
  return { ...view, input };
}
beforeEach(() => {
  testModel.mockReset();
});
it('runs a single test in place and clears both fields', async () => {
  testModel.mockResolvedValue({ output: 'private result', elapsedMs: 15, tokens: 8 });
  const { input } = setup();
  expect(await screen.findByText('private result')).toBeInTheDocument();
  expect(testModel).toHaveBeenCalledWith(
    { endpoint: 'ollama', model: 'demo', prompt: 'private text' },
    expect.any(AbortSignal),
  );
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_copy' }));
  expect(copy).toHaveBeenCalledWith('private result');
  expect(screen.getByText('com_ui_copied')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_clear' }));
  expect(input).toHaveValue('');
  expect(screen.queryByText('private result')).not.toBeInTheDocument();
  expect(JSON.stringify(localStorage)).not.toContain('private');
});
it('stops a pending test and discards its output', async () => {
  testModel.mockImplementation(
    (_input, signal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(new Error('stop'))),
      ),
  );
  setup();
  expect(await screen.findByRole('timer')).toHaveTextContent('00:00');
  expect(screen.getByRole('status')).toHaveTextContent('com_test_running');
  fireEvent.click(await screen.findByRole('button', { name: 'com_ui_stop' }));
  expect(await screen.findByText('com_test_stopped')).toBeInTheDocument();
  expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  expect(testModel).toHaveBeenCalledTimes(1);
});
it('supports retry without exposing server error text', async () => {
  testModel
    .mockRejectedValueOnce(new Error('sensitive'))
    .mockResolvedValueOnce({ output: 'done', elapsedMs: 1 });
  setup();
  expect(await screen.findByRole('alert')).toHaveTextContent('com_test_failed');
  expect(screen.queryByText('sensitive')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
  expect(await screen.findByText('done')).toBeInTheDocument();
});
