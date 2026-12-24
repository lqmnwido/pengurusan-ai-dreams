import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Sources from '../Sources';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, values?: { name?: string }) =>
    values?.name ? `${key} ${values.name}` : key,
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: {
    getKnowledgeSources: jest.fn(),
    getKnowledgeBucket: jest.fn(),
    importKnowledgeFile: jest.fn(),
  },
}));

function setup(entry = '/ai/datasets/sources') {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
          logger: { log: console.log, warn: console.warn, error: jest.fn() },
        })
      }
    >
      <MemoryRouter initialEntries={[entry]}>
        <Sources />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(dataService.getKnowledgeSources).mockResolvedValue([
    {
      id: 'company',
      name: 'Company documents',
      kind: 'minio',
      buckets: ['documents', 'reports'],
    },
  ]);
  jest.mocked(dataService.getKnowledgeBucket).mockResolvedValue({
    folders: ['policies/'],
    objects: [{ key: 'report.pdf', size: 1024 }],
    nextCursor: 'page+two=',
  });
});

it('renders a separate card for every bucket without fetching their contents', async () => {
  setup();
  const documents = await screen.findByRole('button', { name: /documents Company documents/ });
  expect(documents).toBeEnabled();
  expect(screen.getByRole('button', { name: /reports Company documents/ })).toBeInTheDocument();
  expect(dataService.getKnowledgeBucket).not.toHaveBeenCalled();
  fireEvent.click(documents);
  expect(await screen.findByText('report.pdf')).toBeInTheDocument();
  expect(screen.getByText('1.0 KB')).toBeInTheDocument();
  expect(dataService.getKnowledgeBucket).toHaveBeenCalledWith({
    sourceId: 'company',
    bucket: 'documents',
    prefix: '',
    cursor: undefined,
  });
});

it('opens folders, searches by prefix, and pages using the storage continuation token', async () => {
  setup('/ai/datasets/sources?source=company&bucket=documents');
  fireEvent.click(await screen.findByRole('button', { name: 'com_ui_next' }));
  await waitFor(() =>
    expect(dataService.getKnowledgeBucket).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'page+two=' }),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'com_sources_first_page' }));
  fireEvent.click(await screen.findByRole('button', { name: 'policies/' }));
  await waitFor(() =>
    expect(dataService.getKnowledgeBucket).toHaveBeenLastCalledWith(
      expect.objectContaining({ prefix: 'policies/', cursor: undefined }),
    ),
  );
  fireEvent.change(screen.getByLabelText('com_sources_search'), {
    target: { value: 'annual reports/' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_search' }));
  await waitFor(() =>
    expect(dataService.getKnowledgeBucket).toHaveBeenLastCalledWith(
      expect.objectContaining({ prefix: 'annual reports/', cursor: undefined }),
    ),
  );
});

it('imports the selected file from its exact source and bucket', async () => {
  jest.mocked(dataService.importKnowledgeFile).mockResolvedValue({
    user: 'owner',
    file_id: 'indexed-file',
    bytes: 1024,
    embedded: true,
    filepath: '/uploads/report.pdf',
    filename: 'report.pdf',
    type: 'application/pdf',
    usage: 0,
    temp_file_id: 'indexed-file',
    object: 'file',
    createdAt: '2026-12-24T00:00:00Z',
    updatedAt: '2026-12-24T00:00:00Z',
  });
  setup('/ai/datasets/sources?source=company&bucket=reports');
  fireEvent.click(
    await screen.findByRole('button', { name: 'com_sources_import_file report.pdf' }),
  );
  await waitFor(() =>
    expect(dataService.importKnowledgeFile).toHaveBeenCalledWith({
      sourceId: 'company',
      bucket: 'reports',
      path: 'report.pdf',
    }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('com_ui_knowledge_indexed');
});

it('shows a safe error and retries bucket loading', async () => {
  jest
    .mocked(dataService.getKnowledgeBucket)
    .mockRejectedValueOnce(new Error('private-credentials'));
  setup('/ai/datasets/sources?source=company&bucket=documents');
  expect(await screen.findByRole('alert')).toHaveTextContent('com_sources_load_error');
  expect(screen.queryByText('private-credentials')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
  expect(await screen.findByText('report.pdf')).toBeInTheDocument();
});

it('handles an empty bucket and prevents browsing an unconfigured bucket', async () => {
  jest.mocked(dataService.getKnowledgeBucket).mockResolvedValue({ folders: [], objects: [] });
  const view = setup('/ai/datasets/sources?source=company&bucket=documents');
  expect(await screen.findByText('com_sources_empty')).toBeInTheDocument();
  view.unmount();
  jest.mocked(dataService.getKnowledgeBucket).mockClear();
  setup('/ai/datasets/sources?source=company&bucket=private');
  expect(await screen.findByRole('alert')).toHaveTextContent('com_sources_not_found');
  expect(dataService.getKnowledgeBucket).not.toHaveBeenCalled();
});

it('does not announce indexing success when import fails', async () => {
  jest
    .mocked(dataService.importKnowledgeFile)
    .mockRejectedValueOnce(new Error('private-provider-error'));
  setup('/ai/datasets/sources?source=company&bucket=reports');
  fireEvent.click(
    await screen.findByRole('button', { name: 'com_sources_import_file report.pdf' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('com_ui_knowledge_import_failed');
  expect(screen.queryByText('private-provider-error')).not.toBeInTheDocument();
  expect(screen.queryByText('com_ui_knowledge_indexed')).not.toBeInTheDocument();
});

it('keeps complete file names when searching by a partial name', async () => {
  jest
    .mocked(dataService.getKnowledgeBucket)
    .mockResolvedValue({ folders: [], objects: [{ key: 'report.pdf', size: 1024 }] });
  setup('/ai/datasets/sources?source=company&bucket=documents&prefix=rep');
  expect(await screen.findByText('report.pdf')).toBeInTheDocument();
  expect(screen.queryByText('ort.pdf')).not.toBeInTheDocument();
});

it('opens API source imports directly in the indexed document view', async () => {
  jest
    .mocked(dataService.getKnowledgeSources)
    .mockResolvedValue([{ id: 'records-api', name: 'Records API', kind: 'api' }]);
  setup();
  expect(await screen.findByRole('link', { name: 'com_ui_knowledge_import' })).toHaveAttribute(
    'href',
    '/ai/datasets/documents?view=files&importSource=records-api',
  );
});
