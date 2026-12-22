import { SystemRoles } from 'librechat-data-provider';
import { getPentadbiranRoleAssignment, resolvePentadbiranRole } from './pentadbiran';

const config = { baseUrl: 'https://gateway.example.com/pentadbiran/v1', adminRoleId: '01' };
const identity = 'employee';
const accessToken = 'test-access-token';
const roleName = '(ICT) PENTADBIR SISTEM';

function mockGateway(roles: Response) {
  return jest
    .fn()
    .mockResolvedValueOnce(
      Response.json({ id: 'record-id', senaraiPeranan: [{ id: '01', keterangan: roleName }] }),
    )
    .mockResolvedValueOnce(roles);
}

it('uses the signed-in identity, requires an authenticated assignment, and keeps its label', async () => {
  const fetch = mockGateway(Response.json({ data: [{ idPeranan: '01' }], totalItems: 1 }));
  const assignment = await resolvePentadbiranRole({ config, identity, accessToken, fetch });
  expect(assignment).toEqual({ roleName });
  expect(getPentadbiranRoleAssignment({ role: SystemRoles.USER }, assignment)).toMatchObject({
    role: SystemRoles.ADMIN,
  });
  const requests = fetch.mock.calls.map(([url]) => url.toString());
  expect(requests).toEqual([
    'https://gateway.example.com/pentadbiran/v1/pengguna/check?id=employee&authId=employee',
    'https://gateway.example.com/pentadbiran/v1/peranan-pengguna?idPengguna=record-id&authId=employee',
  ]);
  for (const [, options] of fetch.mock.calls) {
    expect(options.headers.Authorization).toBe('Bearer test-access-token');
    expect(options.redirect).toBe('error');
  }
});

it('demotes an admin whose authenticated assignments no longer include role 01', async () => {
  const fetch = mockGateway(Response.json([{ idPeranan: '02' }]));
  const assignment = await resolvePentadbiranRole({ config, identity, accessToken, fetch });
  expect(assignment).toEqual({ roleName: null });
  expect(getPentadbiranRoleAssignment({ role: SystemRoles.ADMIN }, assignment)).toMatchObject({
    role: SystemRoles.USER,
    demoted: true,
  });
});

it('does not grant a role from account lookup alone after a rejected roles request', async () => {
  const fetch = mockGateway(new Response(null, { status: 403 }));
  await expect(
    resolvePentadbiranRole({ config, identity, accessToken, fetch }),
  ).rejects.toMatchObject({
    status: 403,
  });
});
