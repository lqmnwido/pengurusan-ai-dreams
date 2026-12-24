import { RecoilRoot } from 'recoil';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import Prompts from '../Prompts';

const mockTransfer = jest.fn();
const mockRefetch = jest.fn();
let mockError = false;
const group = {
  _id: 'prompt-one',
  name: 'Policy summary',
  category: 'Work',
  author: 'owner',
  authorName: 'Owner',
  source: 'native',
  productionPrompt: { prompt: 'Summarize this policy.' },
};
jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner' } }),
  useHasAccess: () => false,
  useDebounce: (value: string) => value,
  useCategories: () => ({ categories: [] }),
  usePromptContent: () => ({
    text: 'Summarize this policy.',
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock('../workspace/testing', () => ({ useTestTransfer: () => mockTransfer }));
jest.mock('~/data-provider', () => ({
  usePromptGroupsInfiniteQuery: () => ({
    data: { pages: [{ promptGroups: [group] }] },
    isLoading: false,
    isError: mockError,
    refetch: mockRefetch,
  }),
  useGetPromptGroup: () => ({ data: group, isLoading: false, isError: false }),
}));
jest.mock('~/components/Prompts/display/PromptResolvedBody', () => ({
  __esModule: true,
  default: ({ mainText }: { mainText: string }) => <p>{mainText}</p>,
}));
jest.mock('~/components/Prompts/dialogs/CreatePromptDialog', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('~/components/Prompts/dialogs/SharePrompt', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('~/components/Prompts/display/PromptVariables', () => ({
  __esModule: true,
  default: () => null,
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockError = false;
});
it('previews a selected prompt and hands its resolved text to testing only on request', () => {
  render(
    <MemoryRouter>
      <RecoilRoot>
        <Prompts />
      </RecoilRoot>
    </MemoryRouter>,
  );
  expect(screen.getByText('com_workspace_select_prompt')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Policy summary/ }));
  expect(screen.getByText('Summarize this policy.')).toBeInTheDocument();
  expect(mockTransfer).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'com_workspace_test_prompt' }));
  expect(mockTransfer).toHaveBeenCalledWith('Summarize this policy.', 'Policy summary');
  expect(screen.getByRole('link', { name: 'com_workspace_open_prompt' })).toHaveAttribute(
    'href',
    '/prompts/prompt-one',
  );
});
it('provides retry and keeps creation hidden without create permission', () => {
  mockError = true;
  render(
    <MemoryRouter>
      <RecoilRoot>
        <Prompts />
      </RecoilRoot>
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('com_workspace_prompts_error');
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
  expect(mockRefetch).toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'com_ui_create_prompt' })).not.toBeInTheDocument();
});
