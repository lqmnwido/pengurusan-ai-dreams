import { expect, test } from '@playwright/test';
import { clickHouseTheme } from '../../packages/client/src/theme/themes/clickhouse';
import { getAccessToken, requestJson } from '../specs/mock/helpers';

test.setTimeout(180_000);

for (const mode of ['light', 'dark']) {
  test(`connects workspace features in ${mode} mode`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 960 });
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
    await page.goto('/ai/configuration/models');
    await page.getByRole('button', { name: 'Find a page', exact: true }).click();
    await page.getByLabel('Search pages', { exact: true }).fill('Groups');
    await page.getByRole('dialog').getByRole('link', { name: 'Groups', exact: true }).click();
    await expect(page).toHaveURL(/\/ai\/access\/users\?tab=groups$/);
    await expect(page.getByRole('tab', { name: 'Groups', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.screenshot({ path: testInfo.outputPath(`access-${mode}.png`) });

    await page.goto('/ai/prompts/library');
    await expect(page.getByRole('heading', { name: 'Prompt Library', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Create Prompt', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByLabel('Prompt Name', { exact: true })
      .fill(`Workspace policy ${mode}`);
    await page
      .getByRole('dialog')
      .getByLabel('Prompt text input field', { exact: true })
      .fill('Summarize the approval policy in three sentences.');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Create Prompt', exact: true })
      .click();
    await expect(page).toHaveURL(/\/prompts\//);
    await page.goto('/ai/prompts/library');
    await page.getByRole('button', { name: new RegExp(`Workspace policy ${mode}`) }).click();
    await expect(
      page.getByText('Summarize the approval policy in three sentences.', { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`prompts-${mode}.png`) });
    await page.getByRole('button', { name: 'Test this prompt', exact: true }).click();
    await expect(page).toHaveURL(/\/ai\/testing\/playground$/);
    const modelRow = page.getByRole('row').filter({ hasText: 'mock-model-c' }).first();
    await modelRow.getByRole('link', { name: /^(Test response|Try in playground)$/ }).click();
    await expect(page.getByRole('textbox', { name: 'Test prompt', exact: true })).toHaveValue(
      'Summarize the approval policy in three sentences.',
    );
    expect(page.url()).not.toContain('Summarize');
    let generations = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/models/test')
        generations++;
    });
    await page.getByRole('button', { name: 'Test response', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Model response', exact: true })).toBeVisible();
    await page.getByLabel('Result title', { exact: true }).fill(`Workspace result ${mode}`);
    await page.getByRole('button', { name: 'Save test result', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Test result saved.', exact: true }),
    ).toBeDisabled();
    await page.goto('/ai/testing/results');
    const result = page.getByRole('listitem').filter({ hasText: `Workspace result ${mode}` });
    await result.getByRole('button', { name: 'View result', exact: true }).click();
    await page.screenshot({ path: testInfo.outputPath(`results-${mode}.png`) });
    await page.getByRole('button', { name: 'Open input in testing', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Test prompt', exact: true })).toHaveValue(
      'Summarize the approval policy in three sentences.',
    );
    expect(generations).toBe(1);

    const token = await getAccessToken(page);
    const agent = await requestJson<{ id: string }>(page, {
      path: '/api/agents',
      token,
      method: 'POST',
      body: {
        name: `Workspace agent ${mode}`,
        provider: 'Mock Provider A',
        model: 'mock-model-a',
        model_parameters: {},
      },
    });
    await page.goto(`/ai/testing/agents?agent=${encodeURIComponent(agent.id)}`);
    await page.getByRole('link', { name: 'Use in pipeline', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'New pipeline', exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: /Select an agent/ })).toContainText(
      `Workspace agent ${mode}`,
    );
    await page.getByLabel('Name', { exact: true }).fill(`Agent flow ${mode}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Pipeline saved.', { exact: true })).toBeVisible();
    await page
      .locator('article')
      .filter({ hasText: `Agent flow ${mode}` })
      .getByRole('link', { name: 'Test AI agent', exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/ai/testing/agents\\?agent=${agent.id}$`));
    await page.getByRole('link', { name: 'Create API service', exact: true }).click();
    await expect(page.getByRole('combobox', { name: /^Agents/ })).toContainText(
      `Workspace agent ${mode}`,
    );
    await page.screenshot({ path: testInfo.outputPath(`services-${mode}.png`) });

    for (const path of [
      '/ai/configuration/models',
      '/ai/prompts/library',
      '/ai/datasets/documents',
      '/ai/datasets/sources',
      '/ai/configuration/pipelines',
      '/ai/access/users?tab=groups',
      '/ai/testing/results',
    ]) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath(`workspace-mobile-${mode}.png`) });
  });
}
