import { expect, test } from '@playwright/test';
import { clickHouseTheme } from '../../packages/client/src/theme/themes/clickhouse';

for (const mode of ['light', 'dark']) {
  test(`browses bucket cards and folders in ${mode} mode`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 800 });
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
    await page.route('**/api/files/knowledge/sources', (route) =>
      route.fulfill({
        json: [
          {
            id: 'company',
            name: 'Company documents',
            kind: 'minio',
            buckets: ['documents', 'reports'],
          },
        ],
      }),
    );
    await page.route('**/api/files/knowledge/objects?**', (route) => {
      const query = new URL(route.request().url()).searchParams;
      if (query.get('prefix'))
        return route.fulfill({
          json: {
            folders: [],
            objects: [
              { key: 'policies/Policy 2026.pdf', size: 4096, modified: '2026-12-24T00:00:00Z' },
            ],
          },
        });
      if (query.get('cursor'))
        return route.fulfill({
          json: {
            folders: [],
            objects: [{ key: 'Second page.pdf', size: 2048 }],
          },
        });
      return route.fulfill({
        json: {
          folders: ['policies/'],
          objects: [{ key: 'Handbook.pdf', size: 1048576, modified: '2026-12-24T00:00:00Z' }],
          nextCursor: 'next+page=',
        },
      });
    });
    await page.goto('/ai/datasets/sources');
    await expect(page.getByRole('button', { name: /documents Company documents/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /reports Company documents/ })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`bucket-cards-${mode}.png`) });
    await page.getByRole('button', { name: /documents Company documents/ }).click();
    await expect(page.getByRole('columnheader', { name: 'Last modified' })).toBeVisible();
    await expect(page.getByText('Handbook.pdf', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Second page.pdf', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'First page', exact: true }).click();
    await page.getByRole('button', { name: 'policies/', exact: true }).click();
    await expect(page.getByText('Policy 2026.pdf', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Import policies/Policy 2026.pdf into RAG', exact: true }),
    ).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath(`bucket-files-${mode}.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByLabel('Search by path prefix', { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`bucket-mobile-${mode}.png`) });
    await page.getByRole('link', { name: 'All sources', exact: true }).click();
    await expect(page.getByRole('button', { name: /reports Company documents/ })).toBeVisible();
  });
}
