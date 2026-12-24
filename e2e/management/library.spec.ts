import { expect, test } from '@playwright/test';
import { clickHouseTheme } from '../../packages/client/src/theme/themes/clickhouse';

for (const mode of ['light', 'dark']) {
  test(`organizes the knowledge library in ${mode} mode`, async ({ page }, testInfo) => {
    const parent = `Finance-${mode}`;
    const folder = `${parent}/Policies`;
    const name = `Approval policy ${mode}`;
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ mode, definition }) => {
        localStorage.setItem('color-theme', mode);
        if (mode === 'dark') {
          localStorage.setItem('theme-definition', JSON.stringify(definition));
          localStorage.setItem('theme-source', 'definition');
        }
      },
      { mode, definition: clickHouseTheme },
    );
    await page.goto('/ai/datasets');
    await expect(
      page.getByRole('heading', { name: 'Knowledge library', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'New folder', exact: true }).click();
    await page.getByLabel('Folder path', { exact: true }).fill(folder);
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('heading', { name: folder, exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: folder, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Add dataset', exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('dialog').getByLabel('Category', { exact: true }).fill('Governance');
    await expect(page.getByLabel('Folder', { exact: true })).toHaveValue(folder);
    await page
      .getByLabel('Description', { exact: true })
      .fill('Approval policies and operating procedures.');
    await page.getByText('Upload or replace a document', { exact: true }).click();
    const upload = page.getByLabel('Upload and index document', { exact: true });
    await upload.setInputFiles({
      name: `approval-${mode}.txt`,
      mimeType: 'text/plain',
      buffer: Buffer.from('Manager approval is required for purchases.'),
    });
    await expect(page.getByLabel(`approval-${mode}.txt`, { exact: true })).toBeChecked();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Dataset saved.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('rowheader', { name: new RegExp(name) })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Governance', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Folder', { exact: true }).fill(parent);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('heading', { name: parent, exact: true })).toBeVisible();
    await page.getByRole('combobox', { name: 'Category', exact: true }).click();
    await page.getByRole('option', { name: 'Governance (1)', exact: true }).click();
    await expect(page).toHaveURL(/category=Governance/);
    await page.getByLabel('Search datasets', { exact: true }).fill('not-present');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText('No matching datasets.', { exact: true })).toBeVisible();
    await page.getByLabel('Search datasets', { exact: true }).fill('');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('rowheader', { name: new RegExp(name) })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`library-${mode}.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`library-mobile-${mode}.png`) });
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.getByRole('button', { name: /^Indexed documents/ }).click();
    await expect(page.getByText(`approval-${mode}.txt`, { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`documents-${mode}.png`) });
    await page.getByRole('button', { name: 'Datasets', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('group', {
        name: 'Delete this dataset? The underlying documents and source files will be kept.',
      })
      .getByRole('button', { name: 'Confirm', exact: true })
      .click();
    await expect(page.getByRole('rowheader', { name: new RegExp(name) })).toHaveCount(0);
    await page.getByRole('button', { name: new RegExp(`${parent} / Policies`) }).click();
    await page.getByRole('button', { name: 'Delete folder', exact: true }).click();
    await page
      .getByRole('group', {
        name: 'Delete this empty folder? Datasets and their documents are kept.',
        exact: true,
      })
      .getByRole('button', { name: 'Confirm', exact: true })
      .click();
    await page.getByRole('button', { name: new RegExp(`^${parent} 0$`) }).click();
    await page.getByRole('button', { name: 'Delete folder', exact: true }).click();
    await page
      .getByRole('group', {
        name: 'Delete this empty folder? Datasets and their documents are kept.',
        exact: true,
      })
      .getByRole('button', { name: 'Confirm', exact: true })
      .click();
  });
}
