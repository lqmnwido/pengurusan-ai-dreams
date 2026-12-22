import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Datasets from '../Datasets';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner' } }),
}));
jest.mock('~/data-provider', () => ({
  useGetFiles: () => ({
    data: [
      { file_id: 'old', filename: 'Policy.pdf' },
      { file_id: 'new', filename: 'Updated.pdf' },
    ],
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useUploadFileMutation: () => ({ mutate: jest.fn(), isLoading: false }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: { listDatasets: jest.fn(), saveDataset: jest.fn(), deleteDataset: jest.fn() },
}));
const record = {
  id: '8ff2f03d-9eb7-4d1e-9ab0-f455d624d00b',
  revision: 1,
  name: 'Policies',
  description: 'HR policies',
  tags: ['HR'],
  fileIds: ['old'],
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};
function setup() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
          logger: { log: console.log, warn: console.warn, error: jest.fn() },
        })
      }
    >
      <MemoryRouter>
        <Datasets />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(dataService.listDatasets)
    .mockResolvedValue({ items: [record], total: 1, offset: 0, limit: 20 });
});
it('creates a dataset with metadata and document membership', async () => {
  jest.mocked(dataService.saveDataset).mockResolvedValue(record);
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'com_dataset_create' }));
  fireEvent.change(screen.getByLabelText('com_ui_name'), { target: { value: 'New policies' } });
  fireEvent.change(screen.getByLabelText('com_dataset_tags'), {
    target: { value: 'HR, approved, HR' },
  });
  fireEvent.click(screen.getByLabelText('Policy.pdf'));
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() =>
    expect(dataService.saveDataset).toHaveBeenCalledWith(
      { name: 'New policies', description: '', tags: ['HR', 'approved'], fileIds: ['old'] },
      undefined,
    ),
  );
  expect(await screen.findByText('com_dataset_saved')).toBeInTheDocument();
});
it('edits the selected dataset using its revision and persists replacement membership', async () => {
  jest
    .mocked(dataService.saveDataset)
    .mockResolvedValue({ ...record, fileIds: ['new'], revision: 2 });
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'com_ui_edit' }));
  fireEvent.click(screen.getByLabelText('Policy.pdf'));
  fireEvent.click(screen.getByLabelText('Updated.pdf'));
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() =>
    expect(dataService.saveDataset).toHaveBeenCalledWith(
      { name: 'Policies', description: 'HR policies', tags: ['HR'], fileIds: ['new'] },
      record,
    ),
  );
});
it('does not expose backend diagnostics on load failure and allows retry', async () => {
  jest
    .mocked(dataService.listDatasets)
    .mockRejectedValueOnce(new Error('private database password'));
  setup();
  expect(await screen.findByRole('alert')).toHaveTextContent('com_dataset_error');
  expect(screen.queryByText('private database password')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
  expect(await screen.findByText('Policies')).toBeInTheDocument();
});
