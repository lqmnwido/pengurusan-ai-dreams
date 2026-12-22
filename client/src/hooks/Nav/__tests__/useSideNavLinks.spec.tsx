import { renderHook } from '@testing-library/react';
import useSideNavLinks from '../useSideNavLinks';

jest.mock('~/hooks', () => ({
  useHasAccess: () => true,
  useMCPServerManager: () => ({ availableMCPServers: [] }),
  useGetAgentsConfig: () => ({ agentsConfig: {} }),
  useAgentCapabilities: () => ({ skillsEnabled: false }),
}));
jest.mock('~/components/Prompts', () => ({ PromptsAccordion: () => null }));
jest.mock('~/components/Skills', () => ({ SkillsAccordion: () => null }));

it('omits Memories and Bookmarks even when the user has access to both features', () => {
  const { result } = renderHook(() =>
    useSideNavLinks({
      keyProvided: true,
      interfaceConfig: { memories: true, bookmarks: true },
      endpointsConfig: {},
    }),
  );
  expect(result.current.map((link) => link.id)).not.toContain('memories');
  expect(result.current.map((link) => link.id)).not.toContain('bookmarks');
  expect(result.current.map((link) => link.id)).toContain('prompts');
});
