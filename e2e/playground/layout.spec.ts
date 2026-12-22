import { expect, test } from '@playwright/test';

test('keeps the spinner beside its label and centers the loading group', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 920 });
  await page.goto('/ai/testing/playground?endpoint=ollama&model=llama3.2%3A3b');
  await page.locator('#test-input').fill('Example');
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/models/test', async (route) => {
    await pending;
    await route.fulfill({ json: { output: 'Example result', elapsedMs: 1450, tokens: 28 } });
  });
  await page.locator('#test-input').locator('..').locator('button[type=submit]').click();
  const panel = page
    .locator('section')
    .filter({ has: page.getByRole('timer') })
    .last();
  try {
    await expect(page.getByRole('timer')).toBeVisible();
    for (const width of [1600, 634, 390]) {
      await page.setViewportSize({ width, height: 920 });
      const status = panel.getByRole('status');
      await expect(status).toBeVisible();
      const dimensions = await status.evaluate((element) => {
        const icon = element.querySelector('svg')!.getBoundingClientRect();
        const label = element.querySelector('span')!.getBoundingClientRect();
        const box = element.closest('section')!.getBoundingClientRect();
        return {
          gap: label.left - icon.right,
          offset: Math.abs((label.right + icon.left - box.right - box.left) / 2),
        };
      });
      expect(dimensions.gap).toBeLessThan(16);
      expect(dimensions.offset).toBeLessThan(5);
      await panel.screenshot({ path: testInfo.outputPath('loading-' + width + '.png') });
    }
  } finally {
    release();
  }
  await expect(page.getByText('Example result')).toBeVisible();
});
