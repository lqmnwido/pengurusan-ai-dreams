import { expect, test } from '@playwright/test';

test('creates, updates and reopens a dataset with indexed replacement documents', async ({
  page,
}) => {
  await page.goto('/ai/datasets/documents');
  await page.getByRole('button', { name: 'Add dataset', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('E2E policies');
  await page.getByLabel('Description', { exact: true }).fill('Initial policies');
  await page.getByText('Upload or replace a document', { exact: true }).click();
  await page.getByLabel('Upload and index document', { exact: true }).setInputFiles({
    name: 'policy.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Department policy: approval is required.'),
  });
  await expect(page.getByLabel('policy.txt', { exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Dataset saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('rowheader', { name: /E2E policies/ })).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Description', { exact: true }).fill('Revised policies');
  const replacement = page.getByRole('combobox', {
    name: 'Replace document when uploading',
    exact: true,
  });
  await page.getByText('Upload or replace a document', { exact: true }).click();
  await replacement.click();
  await page.getByRole('option', { name: 'policy.txt', exact: true }).click();
  await page.getByLabel('Upload and index document', { exact: true }).setInputFiles({
    name: 'revised.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Revised policy: manager approval is required.'),
  });
  await expect(page.getByLabel('revised.txt', { exact: true })).toBeChecked();
  await expect(page.getByLabel('policy.txt', { exact: true })).not.toBeChecked();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Dataset saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Revised policies', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('group', {
      name: 'Delete this dataset? The underlying documents and source files will be kept.',
    })
    .getByRole('button', { name: 'Confirm', exact: true })
    .click();
  await expect(page.getByRole('rowheader', { name: /E2E policies/ })).toHaveCount(0);
});

test('generates a response, saves its snapshot, and reopens it after a reload', async ({
  page,
}) => {
  await page.goto('/ai/testing/playground?endpoint=Mock%20Provider%20A&model=mock-model-a');
  await page
    .getByRole('textbox', { name: 'Test prompt', exact: true })
    .fill('Summarize the approval policy.');
  await page.getByRole('button', { name: 'Test response', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Model response', exact: true })).toBeVisible();
  await page.getByLabel('Result title', { exact: true }).fill('E2E saved policy test');
  await page.getByRole('button', { name: 'Save test result', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Test result saved.', exact: true }),
  ).toBeDisabled();
  await page.goto('/ai/testing/results');
  await expect(
    page.getByRole('heading', { name: 'E2E saved policy test', exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'View result', exact: true }).click();
  await expect(page.getByText('Summarize the approval policy.', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Configuration at test time', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page
    .getByRole('group', { name: 'Delete this saved test result?' })
    .getByRole('button', { name: 'Confirm', exact: true })
    .click();
  await expect(
    page.getByText('No saved test results yet. Run a test and choose Save test result.', {
      exact: true,
    }),
  ).toBeVisible();
});
