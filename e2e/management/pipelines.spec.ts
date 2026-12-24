import { expect, test } from '@playwright/test';
import { clickHouseTheme } from '../../packages/client/src/theme/themes/clickhouse';

for (const mode of ['light', 'dark']) {
  test(`creates, reorders and restores a pipeline in ${mode} mode`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ mode, theme }) => {
        localStorage.setItem('color-theme', mode);
        if (mode === 'dark') {
          localStorage.setItem('theme-definition', JSON.stringify(theme));
          localStorage.setItem('theme-source', 'definition');
        }
      },
      { mode, theme: clickHouseTheme },
    );
    await page.goto('/ai/configuration/schedules');
    await expect(page).toHaveURL(/\/ai\/configuration\/pipelines$/);
    await expect(page.getByRole('link', { name: 'Schedules', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'New pipeline', exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill(`Report ${mode}`);
    for (const name of ['Research', 'Write']) {
      await page.getByRole('button', { name: 'Add step', exact: true }).click();
      await page.getByLabel('Step name', { exact: true }).last().fill(name);
      await page
        .getByLabel('Step description', { exact: true })
        .last()
        .fill(name + ' summary');
      await page
        .getByRole('combobox', { name: /Step model/ })
        .last()
        .click();
      await page
        .getByRole('option', { name: /mock-model-c/ })
        .first()
        .click();
    }
    await page.getByRole('button', { name: 'Move Write up' }).click();
    await page.screenshot({ path: testInfo.outputPath(`pipeline-editor-${mode}.png`) });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Pipeline saved.', { exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: `Edit Report ${mode}`, exact: true }).click();
    await expect(page.getByLabel('Step description', { exact: true }).first()).toHaveValue(
      'Write summary',
    );
    await page.getByRole('button', { name: 'Move Write down' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Pipeline saved.', { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`pipeline-cards-${mode}.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: `Edit Report ${mode}`, exact: true }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`pipeline-mobile-${mode}.png`) });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('button', { name: `Delete Report ${mode}`, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(
      page.getByRole('button', { name: `Edit Report ${mode}`, exact: true }),
    ).toHaveCount(0);
  });
}
