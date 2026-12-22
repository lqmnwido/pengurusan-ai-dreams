/** @jest-environment jsdom */
import {
  createAdminAiRole,
  createAdminAiGroup,
  getAdminAiUsers,
  removeAdminAiGroupMember,
} from './data-service';
import * as endpoints from './api-endpoints';
import request from './request';

afterEach(() => jest.restoreAllMocks());
it('creates a custom role using the standard USER feature permissions', async () => {
  const permissions = { AGENTS: { USE: true, CREATE: false } };
  const get = jest.spyOn(request, 'get').mockResolvedValue({ name: 'USER', permissions });
  const post = jest.spyOn(request, 'post').mockResolvedValue({});
  await createAdminAiRole({ name: 'REVIEWER', description: 'Reviews content' });
  expect(get).toHaveBeenCalledWith(endpoints.getRole('USER'));
  expect(post).toHaveBeenCalledWith(endpoints.adminAiRole(), {
    name: 'REVIEWER',
    description: 'Reviews content',
    permissions,
  });
});
it('creates local groups without assigning directory ownership', async () => {
  const post = jest.spyOn(request, 'post').mockResolvedValue({});
  await createAdminAiGroup({ name: 'Editors', description: '' });
  expect(post).toHaveBeenCalledWith(endpoints.adminAiGroup(), {
    name: 'Editors',
    description: '',
    source: 'local',
  });
});
it('encodes user searches and membership identifiers', async () => {
  const get = jest
    .spyOn(request, 'get')
    .mockResolvedValue({ users: [], total: 0, limit: 20, offset: 0 });
  await getAdminAiUsers(0, 'a+b@example.com');
  expect(get).toHaveBeenCalledWith(expect.stringContaining('search=a%2Bb%40example.com'));
  const remove = jest.spyOn(request, 'delete').mockResolvedValue(undefined);
  await removeAdminAiGroupMember('group/id', 'external/member');
  expect(remove).toHaveBeenCalledWith(
    expect.stringContaining('/group%2Fid/members/external%2Fmember'),
  );
});
