import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Models from '../Models';

const mockCatalog = {
  data: { 'ANM Vision': ['Qwen/Qwen2.5-VL-7B-Instruct'], 'ANM Text': ['Qwen/Qwen3-32B'] },
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: jest.fn(),
};

jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
jest.mock('~/data-provider/Endpoints/models', () => ({ useModelCatalog: () => mockCatalog }));

function setup() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Models testing />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockCatalog.isLoading = false;
  mockCatalog.isError = false;
  mockCatalog.isFetching = false;
});

it('uses actual provider model IDs and preserves them when opening a standalone test', () => {
  setup();
  expect(screen.getByText('Qwen/Qwen2.5-VL-7B-Instruct')).toBeInTheDocument();
  const link = within(screen.getByRole('region', { name: 'com_ai_category_vision' })).getByRole(
    'link',
    { name: 'com_ai_test_model' },
  );
  const query = new URL(link.getAttribute('href')!, 'https://example.test').searchParams;
  expect(query.get('endpoint')).toBe('ANM Vision');
  expect(query.get('model')).toBe('Qwen/Qwen2.5-VL-7B-Instruct');
  expect(query.has('submit')).toBe(false);
});

it('filters by provider or model and explains an empty search', async () => {
  setup();
  const user = userEvent.setup();
  const search = screen.getByRole('textbox', { name: 'com_ai_search_models' });
  await user.type(search, 'ANM Text');
  expect(screen.getByText('Qwen/Qwen3-32B')).toBeInTheDocument();
  expect(screen.queryByText('Qwen/Qwen2.5-VL-7B-Instruct')).not.toBeInTheDocument();
  await user.clear(search);
  await user.type(search, 'unavailable model');
  expect(screen.getByRole('status')).toHaveTextContent('com_ai_models_no_matches');
});

it('keeps usable models visible during a provider outage and supports retry', async () => {
  mockCatalog.isError = true;
  setup();
  expect(screen.getByRole('alert')).toHaveTextContent('com_ai_models_error');
  expect(screen.getByText('Qwen/Qwen3-32B')).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'com_ui_retry' }));
  expect(mockCatalog.refetch).toHaveBeenCalled();
});

it('groups models from different connections by category and leaves unknown IDs unclassified', async () => {
  const old = mockCatalog.data;
  mockCatalog.data = {
    'ANM Vision': ['Qwen/Qwen2.5-VL-7B-Instruct', 'openai/whisper-large-v3', 'private-local-model'],
    'ANM Text': ['Qwen/Qwen3-32B'],
  };
  try {
    setup();
    expect(screen.getByRole('region', { name: 'com_ai_category_vision' })).toHaveTextContent(
      'Qwen/Qwen2.5-VL-7B-Instruct',
    );
    expect(screen.getByRole('region', { name: 'com_ai_category_stt' })).toHaveTextContent(
      'openai/whisper-large-v3',
    );
    expect(screen.getByRole('region', { name: 'com_ai_category_unknown' })).toHaveTextContent(
      'private-local-model',
    );
    expect(screen.getAllByRole('link', { name: 'com_ai_test_model' })).toHaveLength(2);
    expect(
      within(screen.getByRole('region', { name: 'com_ai_category_unknown' })).getByRole('link', {
        name: 'com_workspace_try_model',
      }),
    ).toHaveAttribute('href', expect.stringContaining('private-local-model'));
    expect(
      within(screen.getByRole('region', { name: 'com_ai_category_stt' })).queryByRole('link'),
    ).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /com_ai_category_stt/ }));
    expect(screen.getByText('openai/whisper-large-v3')).toBeInTheDocument();
    expect(screen.queryByText('Qwen/Qwen3-32B')).not.toBeInTheDocument();
  } finally {
    mockCatalog.data = old;
  }
});
