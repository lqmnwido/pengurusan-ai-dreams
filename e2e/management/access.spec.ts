import { expect, test } from '@playwright/test';
import { withMongo } from '../specs/mock/db';
import { getAccessToken } from '../specs/mock/helpers';
import { getPrimaryE2EUser, getSecondaryE2EUser } from '../setup/users.mock';

test('manages custom roles, explicit role saves, groups and memberships', async ({
  page,
  request,
}) => {
  const administrator = getPrimaryE2EUser();
  const member = getSecondaryE2EUser();
  await withMongo(async (db) => {
    await db
      .collection('users')
      .updateOne({ email: administrator.email }, { $set: { emailVerified: true } });
  });
  const registration = await request.post('/api/auth/register', {
    data: { ...member, confirm_password: member.password },
  });
  expect(registration.ok()).toBeTruthy();
  await page.goto('/c/new');
  const token = await getAccessToken(page);
  await expect
    .poll(async () =>
      page.evaluate(async (bearer) => {
        const response = await fetch('/api/user', {
          headers: { Authorization: `Bearer ${bearer}` },
        });
        return response.ok ? (await response.json()).role : '';
      }, token),
    )
    .toBe('ADMIN');
  await page.goto('/ai/access/users');
  await expect(page.getByRole('heading', { name: 'People and access', exact: true })).toBeVisible();
  await expect(
    page.getByRole('combobox', { name: `Assign a role to ${administrator.email}`, exact: true }),
  ).toBeDisabled();
  await page.getByRole('tab', { name: 'Roles', exact: true }).click();
  await page.getByRole('button', { name: 'Add role', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('E2E REVIEWER');
  await dialog.getByLabel('Description', { exact: true }).fill('Reviews the test content');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'E2E REVIEWER', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Users', exact: true }).click();
  const selection = page.getByRole('combobox', {
    name: `Assign a role to ${member.email}`,
    exact: true,
  });
  await selection.click();
  await page.getByRole('option', { name: 'E2E REVIEWER', exact: true }).click();
  await page.getByRole('button', { name: `Save role for ${member.name}`, exact: true }).click();
  await expect(selection).toContainText('E2E REVIEWER');
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: `Assign a role to ${member.email}`, exact: true }),
  ).toContainText('E2E REVIEWER');
  await page.getByRole('tab', { name: 'Groups', exact: true }).click();
  await page.getByRole('button', { name: 'Add group', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('E2E editorial');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Manage members of E2E editorial', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: `Add ${member.name} to group`, exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: `Remove ${member.name} from group`, exact: true }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.reload();
  await page.getByRole('tab', { name: 'Groups', exact: true }).click();
  await page.getByRole('button', { name: 'Manage members of E2E editorial', exact: true }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByRole('button', { name: `Remove ${member.name} from group`, exact: true }),
  ).toBeVisible();
});
