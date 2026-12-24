import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import Results, { SaveResult } from '../Results';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner' } }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: {
    saveTestResult: jest.fn(),
    listSavedTests: jest.fn(),
    getSavedTest: jest.fn(),
    deleteSavedTest: jest.fn(),
  },
}));
const value = {
  id: '8ff2f03d-9eb7-4d1e-9ab0-f455d624d00b',
  title: 'Policy test',
  prompt: 'Question',
  output: 'Answer',
  elapsedMs: 10,
  tokens: 4,
  createdAt: '2026-12-22T00:00:00.000Z',
  configuration: { endpoint: 'ollama', model: 'demo', parameters: { temperature: 0 } },
};
function setup(node: ReactElement) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false } },
          logger: { log: console.log, warn: console.warn, error: jest.fn() },
        })
      }
    >
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => jest.clearAllMocks());
it('saves only after explicit action and prevents duplicate clicks after success', async () => {
  jest.mocked(dataService.saveTestResult).mockResolvedValue(value);
  setup(<SaveResult prompt={value.prompt} result={value} />);
  expect(dataService.saveTestResult).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('com_test_result_title'), {
    target: { value: 'Policy test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'com_test_save' }));
  await waitFor(() =>
    expect(dataService.saveTestResult).toHaveBeenCalledWith(
      expect.objectContaining({
        title: value.title,
        prompt: value.prompt,
        output: value.output,
        configuration: value.configuration,
      }),
    ),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('com_test_saved');
  expect(screen.getByRole('button', { name: 'com_test_saved' })).toBeDisabled();
});
it('reopens a persisted result with its input, output and configuration snapshot', async () => {
  jest
    .mocked(dataService.listSavedTests)
    .mockResolvedValue({ items: [value], total: 1, offset: 0, limit: 20 });
  jest.mocked(dataService.getSavedTest).mockResolvedValue(value);
  setup(<Results />);
  fireEvent.click(await screen.findByRole('button', { name: 'com_test_view' }));
  expect(await screen.findByText('Answer')).toBeInTheDocument();
  expect(screen.getByText(/com_activity_total_tokens: 4/)).toBeInTheDocument();
  expect(screen.getByText('Question')).toBeInTheDocument();
  expect(dataService.getSavedTest).toHaveBeenCalledWith(value.id);
});
it('keeps save errors generic and permits retry', async () => {
  jest
    .mocked(dataService.saveTestResult)
    .mockRejectedValueOnce(new Error('provider-secret'))
    .mockResolvedValue(value);
  setup(<SaveResult prompt={value.prompt} result={value} />);
  fireEvent.change(screen.getByLabelText('com_test_result_title'), {
    target: { value: 'Policy test' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'com_test_save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('com_test_save_failed');
  expect(screen.queryByText('provider-secret')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_test_save' }));
  expect(await screen.findByRole('status')).toHaveTextContent('com_test_saved');
});
