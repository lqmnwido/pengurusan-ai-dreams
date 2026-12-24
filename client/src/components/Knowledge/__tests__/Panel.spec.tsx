import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import Panel from '../Panel';

jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
jest.mock('~/components/AI/Datasets', () => ({
  __esModule: true,
  default: ({ documents }: { documents: ReactNode }) => documents,
}));
jest.mock('~/data-provider', () => ({
  useGetFiles: () => ({ data: [], isLoading: false, isError: false }),
  useUploadFileMutation: () => ({ mutate: jest.fn(), isLoading: false }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: { getKnowledgeSources: jest.fn(), importKnowledgeFile: jest.fn() },
}));

it('opens an API source import from its source card URL and indexes the selected document', async () => {
  jest
    .mocked(dataService.getKnowledgeSources)
    .mockResolvedValue([{ id: 'records-api', name: 'Records API', kind: 'api' }]);
  jest.mocked(dataService.importKnowledgeFile).mockResolvedValue({
    user: 'owner',
    file_id: 'indexed',
    temp_file_id: 'indexed',
    embedded: true,
    bytes: 100,
    filename: 'policy.pdf',
    filepath: '/uploads/policy.pdf',
    object: 'file',
    type: 'application/pdf',
    usage: 0,
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/ai/datasets/documents?view=files&importSource=records-api']}>
        <Panel />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const path = await screen.findByLabelText('com_ui_knowledge_api_path');
  fireEvent.change(path, { target: { value: 'policies/2026.pdf' } });
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_knowledge_import' }));
  await waitFor(() =>
    expect(dataService.importKnowledgeFile).toHaveBeenCalledWith(
      expect.objectContaining({ sourceId: 'records-api', path: 'policies/2026.pdf' }),
    ),
  );
  expect(await screen.findByText('com_ui_knowledge_indexed')).toBeInTheDocument();
});
