import { z } from 'zod';
import { SystemRoles } from 'librechat-data-provider';

const roleId = z.string().trim().min(1);
const roleName = z.string().trim().min(1).max(200);
const account = z.object({
  id: z.string().trim().min(1),
  senaraiPeranan: z.array(z.object({ id: roleId, keterangan: roleName })).optional(),
});
const assignment = z.object({
  idPeranan: roleId,
  idPengguna: z.string().optional(),
  keteranganPeranan: roleName.nullish(),
});
const assignments = z.array(assignment);
const assignmentPage = z.object({ data: assignments, totalItems: z.number().int().optional() });

export interface PentadbiranRole {
  roleName: string | null;
}

export async function resolvePentadbiranRole({
  config,
  identity,
  accessToken,
  fetch: fetchApi,
}: {
  config?: { baseUrl: string; adminRoleId: string };
  identity?: string;
  accessToken?: string;
  fetch: (url: URL, options: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
}): Promise<PentadbiranRole | undefined> {
  if (!config) {
    return undefined;
  }
  if (!identity || !accessToken) {
    throw new Error('Pentadbiran role lookup requires a Keycloak identity and access token');
  }

  const base = new URL(config.baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new Error('Pentadbiran role lookup requires a clean HTTPS API URL');
  }
  base.pathname = base.pathname.replace(/\/?$/, '/');
  const signal = AbortSignal.timeout(8000);
  const get = async (path: string, query: Record<string, string>): Promise<unknown> => {
    const url = new URL(path, base);
    url.search = new URLSearchParams({ ...query, authId: identity }).toString();
    const response = await fetchApi(url, {
      headers: { Authorization: `Bearer ${accessToken}`, authId: identity },
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      throw Object.assign(new Error('Pentadbiran role lookup request failed'), {
        status: response.status,
      });
    }
    return response.json();
  };

  const lookup = await get('pengguna/check', { id: identity });
  const wrapped = z.object({ data: account }).safeParse(lookup);
  const user = wrapped.success ? wrapped.data.data : account.parse(lookup);
  const result = await get('peranan-pengguna', { idPengguna: user.id });
  const page = assignmentPage.safeParse(result);
  const rows = page.success ? page.data.data : assignments.parse(result);
  if (rows.some((row) => row.idPengguna != null && row.idPengguna !== user.id)) {
    throw new Error('Pentadbiran returned roles for a different user');
  }
  const admin = rows.find((row) => row.idPeranan === config.adminRoleId);
  if (!admin) {
    if (page.success && (page.data.totalItems ?? 0) > rows.length) {
      throw new Error('Pentadbiran did not return the complete role list');
    }
    return { roleName: null };
  }
  const name =
    admin.keteranganPeranan ??
    user.senaraiPeranan?.find((role) => role.id === config.adminRoleId)?.keterangan;
  if (!name) {
    throw new Error('Pentadbiran returned an admin assignment without its role name');
  }
  return { roleName: name };
}

export function getPentadbiranRoleAssignment(
  account: { role: string },
  assignment?: PentadbiranRole,
): { role: string; adminRoleGranted: boolean; demoted: boolean } | undefined {
  if (!assignment) {
    return undefined;
  }
  const adminRoleGranted = assignment.roleName !== null;
  const demoted = !adminRoleGranted && account.role === SystemRoles.ADMIN;
  let role = account.role;
  if (adminRoleGranted) {
    role = SystemRoles.ADMIN;
  } else if (demoted) {
    role = SystemRoles.USER;
  }
  return {
    role,
    adminRoleGranted,
    demoted,
  };
}
