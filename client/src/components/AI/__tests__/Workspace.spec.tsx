import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useTestInput, useTestTransfer } from '../workspace/testing';
import { consoleModules } from '../modules';
import Find from '../workspace/Find';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner' } }),
}));
function Location() {
  const location = useLocation();
  return (
    <output aria-label="Location">
      {location.pathname}
      {location.search}
    </output>
  );
}
function Source() {
  const transfer = useTestTransfer();
  return (
    <button
      onClick={() =>
        transfer('Private input', 'Saved test', {
          endpoint: 'Models & tools',
          model: 'model/example',
        })
      }
    >
      {'Transfer'}
    </button>
  );
}
function Target() {
  const [{ prompt, source }] = useTestInput({ endpoint: 'Models & tools', model: 'model/example' });
  return (
    <>
      <textarea aria-label="Input" readOnly value={prompt} />
      <p>{source}</p>
    </>
  );
}
it('finds nested group management and closes after navigation', () => {
  render(
    <MemoryRouter>
      <Find modules={consoleModules} />
      <Location />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'com_workspace_find' }));
  fireEvent.change(screen.getByLabelText('com_workspace_search_pages'), {
    target: { value: 'com_access_groups' },
  });
  expect(screen.queryByRole('link', { name: 'com_ai_models' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'com_access_groups' }));
  expect(screen.getByLabelText('Location')).toHaveTextContent('/ai/access/users?tab=groups');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('searches only the module sections passed by the permission-filtered host', () => {
  const modules = consoleModules.map((module) => ({
    ...module,
    sections: module.sections.filter((section) => section.id !== 'users'),
  }));
  render(
    <MemoryRouter>
      <Find modules={modules} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'com_workspace_find' }));
  fireEvent.change(screen.getByLabelText('com_workspace_search_pages'), {
    target: { value: 'com_access_groups' },
  });
  expect(screen.getByRole('status')).toHaveTextContent('com_workspace_no_pages');
  expect(screen.queryByRole('link', { name: 'com_access_groups' })).not.toBeInTheDocument();
});
it('transfers editable test input in memory without exposing it in URLs or storage', () => {
  render(
    <MemoryRouter initialEntries={['/source']}>
      <Routes>
        <Route path="/source" element={<Source />} />
        <Route path="/ai/testing/playground" element={<Target />} />
      </Routes>
      <Location />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
  expect(screen.getByRole('textbox', { name: 'Input' })).toHaveValue('Private input');
  expect(screen.getByText('Saved test')).toBeInTheDocument();
  expect(screen.getByLabelText('Location')).toHaveTextContent(
    'endpoint=Models+%26+tools&model=model%2Fexample',
  );
  expect(screen.getByLabelText('Location')).not.toHaveTextContent('Private');
  expect(JSON.stringify(localStorage)).not.toContain('Private input');
  expect(JSON.stringify(sessionStorage)).not.toContain('Private input');
});
