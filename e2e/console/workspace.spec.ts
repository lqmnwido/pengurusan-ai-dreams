import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
import { z } from 'zod';
import { themeDefinitionSchema } from 'librechat-data-provider';
import { clickHouseTheme } from '../../packages/client/src/theme/themes/clickhouse';
import { expect, test } from '@playwright/test';

test('the five AI modules open through the authenticated application', async ({ page }) => {
  await page.goto('/ai/configuration');
  await expect(page.getByRole('heading', { level: 1, name: 'Konfigurasi AI' })).toBeVisible();

  for (const [id, label] of [
    ['configuration', 'Konfigurasi AI'],
    ['prompts', 'Prompt AI'],
    ['datasets', 'Dataset AI'],
    ['access', 'Kawalan Akses AI'],
    ['testing', 'Uji Respon AI'],
  ]) {
    const link = page.getByTestId(`nav-panel-ai-${id}`);
    await expect(link).toHaveAccessibleName(label);
    await link.click();
    await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'page');
  }

  const testModel = page.getByRole('link', { name: 'Test response' }).first();
  await expect(testModel).toBeVisible();
  await expect(testModel).toHaveAttribute('href', /endpoint=openAI&model=/);
  const href = await testModel.getAttribute('href');
  const model = new URL(href!, 'http://localhost').searchParams.get('model');
  await testModel.click();
  await expect(page).toHaveURL(/\/c\/new(?:\?|$)/);
  await expect(page.getByRole('button', { name: 'Select a model', exact: true })).toContainText(
    model!,
  );
});

test('direct submodule routes work with mobile navigation closed', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ai/configuration/tools');
  await expect(page.getByRole('heading', { level: 1, name: 'Konfigurasi AI' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tools & MCP', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const open = page.getByTestId('open-sidebar-button');
  await expect(open).toBeVisible();
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('console-mobile.png'),
  });
  await open.click();
  await page.getByTestId('nav-panel-ai-prompts').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Prompt AI' })).toBeVisible();
  await expect(open).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('console-mobile-dark.png'),
  });
});

test('model metadata determines categories and editing changes only the selected model', async ({
  page,
}, testInfo) => {
  const runtime = createServer((request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url !== '/v1/models') {
      response.writeHead(404);
      response.end('{}');
      return;
    }
    response.end(
      JSON.stringify({
        data: [
          { id: 'opaque-vision-alias', capabilities: ['completion', 'vision'] },
          { id: 'opaque-speech-alias', pipeline_tag: 'automatic-speech-recognition' },
          { id: 'opaque-vector-alias', pipeline_tag: 'feature-extraction' },
          { id: 'opaque-text-alias', pipeline_tag: 'text-generation' },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) => runtime.listen(0, '127.0.0.1', resolve));
  const address = runtime.address();
  if (!address || typeof address === 'string')
    throw new Error('Test runtime did not bind a local port');
  try {
    await page.goto('/ai/configuration/models');
    await page.getByRole('button', { name: 'Add models', exact: true }).click();
    const form = page.getByRole('form', { name: 'Add models', exact: true });
    await form.getByLabel('Connection name', { exact: true }).fill('Shared Runtime');
    await form.getByLabel('Connection type').selectOption('vllm');
    await form.getByLabel('API base URL').fill(`http://127.0.0.1:${address.port}/v1`);
    await form.getByLabel('API credential', { exact: true }).fill('console-runtime-test-secret');
    await form.getByLabel('Discover additional models').uncheck();
    await form.getByLabel('Exact API model ID').fill('opaque-vision-alias');
    await form.getByRole('button', { name: 'Add model', exact: true }).click();
    await form.getByLabel('Exact API model ID').nth(1).fill('opaque-speech-alias');
    await form.getByRole('button', { name: 'Add model', exact: true }).click();
    await form.getByLabel('Exact API model ID').nth(2).fill('opaque-vector-alias');
    await expect(form.getByRole('checkbox')).toHaveCount(2);
    const saved = page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/config/role/__base__/changes') &&
        response.request().method() === 'POST',
    );
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saved).status()).toBe(200);
    await page.reload();
    const vision = page.getByRole('region', { name: 'Vision / VLM', exact: true });
    await expect(vision).toContainText('opaque-vision-alias');
    await expect(
      page.getByRole('region', { name: 'Speech recognition', exact: true }),
    ).toContainText('opaque-speech-alias');
    await expect(page.getByRole('region', { name: 'Embeddings', exact: true })).toContainText(
      'opaque-vector-alias',
    );
    await expect(vision).toContainText('Reported by model server');
    await page.screenshot({
      animations: 'disabled',
      path: testInfo.outputPath('server-detected-categories.png'),
    });
    const model = page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: /^opaque-vision-alias/ }) });
    await expect(model.getByRole('button', { name: 'Edit model', exact: true })).toBeEnabled();
    await model.getByRole('button', { name: 'Edit model', exact: true }).click();
    const edit = page.getByRole('form', { name: 'Edit model', exact: true });
    await expect(edit.getByLabel('Exact API model ID')).toHaveCount(1);
    await expect(edit).not.toContainText('opaque-speech-alias');
    await expect(edit.getByLabel('API credential')).toHaveCount(0);
    await expect(edit).toContainText('Reported by model server');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.screenshot({
      animations: 'disabled',
      path: testInfo.outputPath('selected-model-mobile.png'),
    });
    await expect(edit.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
    await edit.getByLabel('Exact API model ID').fill('opaque-text-alias');
    const updated = page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/config/role/__base__/changes') &&
        response.request().method() === 'POST',
    );
    await edit.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await updated).status()).toBe(200);
    await expect(page.getByRole('rowheader', { name: /^opaque-text-alias/ })).toBeVisible();
    await expect(page.getByRole('rowheader', { name: /^opaque-speech-alias/ })).toBeVisible();
    await expect(page.getByRole('rowheader', { name: /^opaque-vector-alias/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('rowheader', { name: /^opaque-text-alias/ })).toBeVisible();
    await expect(page.getByRole('rowheader', { name: /^opaque-vision-alias/ })).toHaveCount(0);
    await expect(page.getByText('console-runtime-test-secret', { exact: true })).toHaveCount(0);
    const selected = page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: /^opaque-text-alias/ }) });
    await selected.getByRole('button', { name: 'Disable connection', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: 'Disable connection', exact: true });
    await confirm.getByRole('button', { name: 'Disable connection', exact: true }).click();
    await expect(page.getByRole('rowheader', { name: /^opaque-text-alias/ })).toHaveCount(0);
  } finally {
    runtime.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      runtime.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('adding an Ollama model installs it and a missing model offers installation', async ({
  page,
}) => {
  const installed = new Set<string>();
  const pulls: string[] = [];
  const runtime = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const input = body ? JSON.parse(body) : {};
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/show') {
      if (installed.has(input.model))
        response.end(JSON.stringify({ capabilities: ['completion'] }));
      else {
        response.writeHead(404);
        response.end('{}');
      }
      return;
    }
    if (request.url === '/api/pull') {
      pulls.push(input.model);
      installed.add(input.model);
      response.setHeader('Content-Type', 'application/x-ndjson');
      response.end(
        [
          { status: 'pulling layer', digest: 'sha256:fixture', total: 100, completed: 100 },
          { status: 'success' },
        ]
          .map((frame) => JSON.stringify(frame))
          .join('\n') + '\n',
      );
      return;
    }
    if (request.url === '/v1/models') {
      response.end(JSON.stringify({ data: [...installed].map((id) => ({ id })) }));
      return;
    }
    response.writeHead(404);
    response.end('{}');
  });
  await new Promise<void>((resolve) => runtime.listen(0, '127.0.0.1', resolve));
  const address = runtime.address();
  if (!address || typeof address === 'string') throw new Error('Fixture did not bind');
  try {
    await page.goto('/ai/configuration/models');
    await page.getByRole('button', { name: 'Add models', exact: true }).click();
    const newConnection = page.getByRole('button', { name: 'New connection', exact: true });
    if (await newConnection.isVisible()) await newConnection.click();
    const form = page.getByRole('form', { name: 'Add models', exact: true });
    await form.getByLabel('Connection name', { exact: true }).fill('Ollama Install Fixture');
    await form.getByLabel('Connection type').selectOption('ollama');
    await form.getByLabel('API base URL').fill(`http://127.0.0.1:${address.port}/v1`);
    await form.getByLabel('No authentication', { exact: true }).check();
    await form.getByLabel('Discover additional models').uncheck();
    await form.getByLabel('Exact API model ID').fill('opaque-install-alias');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      page.getByText('Model installed. Category detection has been refreshed.', { exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    const row = page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: /^opaque-install-alias / }) });
    await expect(row).toContainText('Reported by model server');
    expect(pulls).toEqual(['opaque-install-alias']);
    installed.clear();
    await page.getByRole('button', { name: 'Refresh models', exact: true }).click();
    await expect(row).toContainText('Not available — not installed in Ollama');
    await row.getByRole('button', { name: 'Install', exact: true }).click();
    await expect(
      page.getByText('Model installed. Category detection has been refreshed.', { exact: true }),
    ).toBeVisible();
    expect(pulls).toEqual(['opaque-install-alias', 'opaque-install-alias']);
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(row).toContainText('Reported by model server');
  } finally {
    runtime.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      runtime.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('history uses the original full-height docked layout beside navigation', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/c/new');
  const sidebar = page.getByRole('complementary', { name: 'Control Panel', exact: true });
  const history = page.getByTestId('nav-panel-conversations');
  await expect(history).toBeVisible();
  if ((await history.getAttribute('aria-expanded')) === 'true') await history.click();
  await expect(history).toHaveAttribute('aria-expanded', 'false');
  const menu = sidebar.locator('#chat-history-nav');
  const menuBefore = await menu.boundingBox();
  await history.click();
  const content = sidebar.locator('#sidebar-chat-history');
  await expect(content).toBeVisible();
  await expect(content).toHaveAccessibleName('Chat History');
  await expect(page.getByRole('dialog', { name: 'Chat History' })).toHaveCount(0);
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(568);
  const panelBounds = await content.boundingBox();
  const sidebarBounds = await sidebar.boundingBox();
  expect(panelBounds!.height).toBeCloseTo(sidebarBounds!.height, 0);
  expect(panelBounds!.y).toBeCloseTo(sidebarBounds!.y, 0);
  expect(panelBounds!.x).toBeGreaterThanOrEqual(menuBefore!.x + menuBefore!.width);
  expect((await menu.boundingBox())!.width).toBe(menuBefore!.width);
  await page.locator('main').click({ position: { x: 500, y: 100 } });
  await expect(content).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(content).toBeVisible();
  await page.getByTestId('close-history-button').click();
  await expect(content).toHaveCount(0);
  await expect(history).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(248);
  const send = page.getByTestId('send-button');
  await expect(send).toBeDisabled();
  await expect(send.locator('svg path')).toBeVisible();
  expect(
    await send.evaluate((element) => Number(getComputedStyle(element).opacity)),
  ).toBeGreaterThanOrEqual(0.5);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      document.documentElement.classList.remove('light', 'dark');
      document.documentElement.classList.add(value);
    }, theme);
    const colors = await send.evaluate((element) => {
      const glyph = element.querySelector('svg');
      return {
        button: getComputedStyle(element).color,
        glyph: glyph ? getComputedStyle(glyph).color : '',
      };
    });
    expect(colors.glyph).toBe(colors.button);
    await page.screenshot({
      animations: 'disabled',
      path: testInfo.outputPath(`history-send-${theme}.png`),
    });
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await history.click();
  await expect(content).toBeVisible();
  expect(await sidebar.evaluate((element) => getComputedStyle(element).transitionProperty)).toBe(
    'none',
  );
});

const dreamsTheme = z
  .object({ interface: z.object({ theme: themeDefinitionSchema }) })
  .parse(load(readFileSync('config/themes/dreams.yaml', 'utf8'))).interface.theme;

for (const definition of [dreamsTheme, clickHouseTheme]) {
  test(`enabled send arrow contrasts with its background in ${definition.name}`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript((theme) => {
      localStorage.setItem('theme-definition', JSON.stringify(theme));
      localStorage.setItem('theme-source', 'definition');
    }, definition);
    for (const mode of ['light', 'dark']) {
      await page.addInitScript((value) => localStorage.setItem('color-theme', value), mode);
      await page.goto('/c/new');
      await expect(page.locator('html')).toHaveAttribute('data-theme', definition.name);
      const composer = page.getByRole('textbox', { name: /message/i }).first();
      await composer.fill('Check the send arrow without sending a message');
      const send = page.getByTestId('send-button');
      await expect(send).toBeEnabled();
      const colors = definition.modes?.[mode as 'light' | 'dark']?.colors;
      const rgb = (value: string | undefined) => `rgb(${value?.split(' ').join(', ')})`;
      await expect(send).toHaveCSS('background-color', rgb(colors?.['rgb-button-primary']));
      await expect(send.locator('svg path')).toHaveCSS(
        'stroke',
        rgb(colors?.['rgb-text-inverted']),
      );
      await send.hover();
      await expect(send).toHaveCSS('background-color', rgb(colors?.['rgb-button-primary-hover']));
      const contrast = await send.evaluate((element) => {
        const channel = (value: number) =>
          value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        const luminance = (color: string) => {
          const channels = (color.match(/[\d.]+/g) ?? [])
            .slice(0, 3)
            .map((value) => channel(Number(value) / 255));
          return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
        };
        const fill = luminance(getComputedStyle(element).backgroundColor);
        const glyph = luminance(getComputedStyle(element.querySelector('svg')!).color);
        return (Math.max(fill, glyph) + 0.05) / (Math.min(fill, glyph) + 0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(3);
      await page.screenshot({
        animations: 'disabled',
        path: testInfo.outputPath(`send-${definition.name}-${mode}.png`),
      });
    }
  });
}

test('sidebar scrolling leaves clear space beside the menu and keeps the rail usable', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 650 });
  await page.goto('/c/new');
  const sidebar = page.getByRole('complementary', { name: 'Control Panel', exact: true });
  const history = page.getByTestId('nav-panel-conversations');
  if ((await history.getAttribute('aria-expanded')) !== 'true') await history.click();
  await sidebar.getByTestId('nav-panel-bookmarks').waitFor({ state: 'attached' });
  await expect(page.locator('#sidebar-chat-history')).toBeVisible();
  await page.keyboard.press('Escape');
  const menu = sidebar.locator('#chat-history-nav');
  const geometry = await menu.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const bounds = element
      .querySelector('[data-testid=nav-panel-bookmarks]')!
      .getBoundingClientRect();
    return {
      overflows: element.scrollHeight > element.clientHeight,
      horizontalOverflow: element.scrollWidth > element.clientWidth,
      gap: rect.left + element.clientWidth - bounds.right,
      gutter: getComputedStyle(element).scrollbarGutter,
    };
  });
  expect(geometry.horizontalOverflow).toBe(false);
  expect(geometry.gap).toBeGreaterThanOrEqual(8);
  expect(geometry.gutter).toBe('stable');
  const before = await sidebar.boundingBox();
  await menu.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(sidebar.getByTestId('nav-panel-bookmarks')).toBeInViewport();
  expect((await sidebar.boundingBox())?.width).toBe(before?.width);
  await expect(page.getByTestId('close-sidebar-button')).toBeVisible();
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('sidebar-scroll-bottom.png'),
  });
  await page.getByTestId('close-sidebar-button').click();
  const expand = page.getByTestId('rail-open-sidebar-button');
  await expect(expand).toBeInViewport();
  await expand.click();
  await expect(page.getByTestId('close-sidebar-button')).toBeVisible();
});

test('sidebar branding follows the expanded, collapsed and mobile layouts without the footer label', async ({
  page,
}, testInfo) => {
  await page.addInitScript((theme) => {
    localStorage.setItem('theme-definition', JSON.stringify(theme));
    localStorage.setItem('theme-source', 'definition');
    localStorage.setItem('color-theme', 'dark');
  }, dreamsTheme);
  await page.goto('/c/new');
  const sidebar = page.getByRole('complementary', { name: 'Control Panel', exact: true });
  const logo = sidebar.getByRole('img', { name: 'D-ReAMS Logo', exact: true });
  const close = page.getByTestId('close-sidebar-button');
  await expect(logo).toHaveAttribute('src', 'assets/dreams-wordmark.png');
  await expect
    .poll(() => logo.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0);
  await expect(close).toHaveText('');
  const wordmark = await logo.boundingBox();
  const toggle = await close.boundingBox();
  expect(wordmark && toggle && wordmark.x + wordmark.width <= toggle.x).toBeTruthy();
  await expect(page.getByRole('link', { name: /^LibreChat v/ })).toHaveCount(0);
  await expect(page.getByText('Every AI for Everyone.', { exact: true })).toHaveCount(0);
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('sidebar-brand-expanded.png'),
  });
  await close.click();
  const expand = page.getByTestId('rail-open-sidebar-button');
  await expect(logo).toHaveAttribute('src', 'assets/dreams-mark.png');
  await expect
    .poll(() => logo.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBeGreaterThan(0);
  await expect(logo).toBeInViewport();
  await sidebar.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const mark = await logo.boundingBox();
  const railToggle = await expand.boundingBox();
  expect(mark && railToggle && mark.y + mark.height <= railToggle.y).toBeTruthy();
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('sidebar-brand-collapsed.png'),
  });
  await expand.click();
  await expect(logo).toHaveAttribute('src', 'assets/dreams-wordmark.png');
  await close.click();
  await page.setViewportSize({ width: 390, height: 844 });
  const open = page.getByTestId('header-open-sidebar-button');
  await expect(open).toBeVisible();
  await open.click();
  await expect(logo).toBeInViewport();
  await expect(close).toHaveText('');
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('sidebar-brand-mobile.png'),
  });
});

test('desktop sidebar travels through intermediate widths and the tab uses D-ReAMS branding', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/c/new');
  await expect(page).toHaveTitle('D-ReAMS Pengurusan AI');
  const icon = page.locator('link[rel="icon"]');
  await expect(icon).toHaveCount(1);
  await expect(icon).toHaveAttribute('href', 'assets/dreams-mark.png');
  const sidebar = page.getByRole('complementary', { name: 'Control Panel', exact: true });
  await expect(sidebar).toHaveCSS('width', '248px');
  const sample = (id: string, target: number) =>
    sidebar.evaluate(
      async (element, input) => {
        const button = element.querySelector<HTMLButtonElement>(`[data-testid="${input.id}"]`);
        if (!button) throw new Error('Sidebar toggle is missing');
        const widths: number[] = [];
        const started = performance.now();
        button.click();
        await new Promise<void>((resolve) => {
          const frame = () => {
            const width = element.getBoundingClientRect().width;
            widths.push(width);
            if (
              (widths.length > 1 && Math.abs(width - input.target) < 0.25) ||
              performance.now() - started > 1500
            )
              resolve();
            else requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        return widths;
      },
      { id, target },
    );
  const closing = await sample('close-sidebar-button', 52);
  expect(closing.some((width) => width > 53 && width < 247)).toBe(true);
  await expect(sidebar).toHaveCSS('width', '52px');
  const opening = await sample('rail-open-sidebar-button', 248);
  expect(opening.some((width) => width > 53 && width < 247)).toBe(true);
  await expect(sidebar).toHaveCSS('width', '248px');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sidebar).toHaveCSS('transition-property', 'none');
  await page.getByTestId('close-sidebar-button').click();
  await expect(sidebar).toHaveCSS('width', '52px');
  await expect(page.getByTestId('rail-open-sidebar-button')).toBeInViewport();
});

test('docked history opens from the compact rail and uses the original mobile drawer', async ({
  page,
}) => {
  await page.goto('/c/new');
  const sidebar = page.getByRole('complementary', { name: 'Control Panel', exact: true });
  await page.getByTestId('close-sidebar-button').click();
  const rail = page.getByTestId('rail-open-sidebar-button');
  await expect(rail).toBeVisible();
  const history = page.getByTestId('nav-panel-conversations');
  const panel = sidebar.locator('#sidebar-chat-history');
  await expect(panel).toBeVisible();
  await expect(rail).toBeVisible();
  await expect.poll(async () => (await sidebar.boundingBox())!.width).toBe(372);
  await expect(history).toHaveAttribute('aria-expanded', 'true');
  await expect(history).toHaveText('');
  await history.click();
  await expect(panel).toHaveCount(0);
  await history.click();
  await expect(panel).toBeVisible();
  await expect(rail).toBeVisible();
  await page.getByTestId('close-history-button').click();
  await expect(panel).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('header-open-sidebar-button').click();
  await history.click();
  await expect(panel).toBeVisible();
  await expect.poll(async () => (await panel.boundingBox())!.x).toBeGreaterThanOrEqual(0);
  const mobileBounds = await panel.boundingBox();
  expect(mobileBounds!.x + mobileBounds!.width).toBeLessThanOrEqual(390);
  const drawer = sidebar;
  expect(mobileBounds!.height).toBeCloseTo((await drawer.boundingBox())!.height, 0);
  await panel.getByRole('button', { name: 'Control Panel', exact: true }).click();
  await expect(history).toBeVisible();
  await history.click();
  await expect(panel).toBeVisible();
  await page.getByTestId('close-history-button').click();
  await expect(sidebar).toBeHidden();
});

for (const definition of [dreamsTheme, clickHouseTheme]) {
  test(`history colors and icon rail remain independent in ${definition.name}`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript((theme) => {
      localStorage.setItem('theme-definition', JSON.stringify(theme));
      localStorage.setItem('theme-source', 'definition');
    }, definition);
    for (const mode of ['light', 'dark']) {
      await page.addInitScript((value) => localStorage.setItem('color-theme', value), mode);
      await page.goto('/c/new');
      await expect(page.locator('html')).toHaveAttribute('data-theme', definition.name);
      const panel = page.locator('#sidebar-chat-history');
      await expect(panel).toBeVisible();
      const panelColors = await panel.evaluate((element) => {
        const style = getComputedStyle(element);
        const channel = (value: number) =>
          value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        const luminance = (color: string) => {
          const channels = (color.match(/[\d.]+/g) ?? [])
            .slice(0, 3)
            .map((value) => channel(Number(value) / 255));
          return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
        };
        const fill = luminance(style.backgroundColor);
        const text = luminance(style.color);
        return {
          background: style.backgroundColor,
          contrast: (Math.max(fill, text) + 0.05) / (Math.min(fill, text) + 0.05),
        };
      });
      const menuColor = await page
        .locator('[data-theme-region="sidebar"]')
        .evaluate((element) => getComputedStyle(element.firstElementChild!).backgroundColor);
      const chatColor = await page
        .getByRole('main')
        .evaluate(
          (element) => getComputedStyle(element.closest('.bg-surface-canvas')!).backgroundColor,
        );
      expect(panelColors.background).not.toBe(menuColor);
      expect(panelColors.background).not.toBe(chatColor);
      expect(panelColors.contrast).toBeGreaterThanOrEqual(4.5);
      const panelWidth = (await panel.boundingBox())!.width;
      await page.getByTestId('close-sidebar-button').click();
      const rail = page.getByTestId('rail-open-sidebar-button');
      await expect(rail).toBeVisible();
      await expect(panel).toBeVisible();
      const history = page.getByTestId('nav-panel-conversations');
      await expect(history).toHaveText('');
      await expect(history).toHaveAccessibleName('Chat History');
      await expect.poll(async () => (await panel.boundingBox())!.width).toBe(panelWidth);
      await page.screenshot({
        animations: 'disabled',
        path: testInfo.outputPath(`history-rail-${definition.name}-${mode}.png`),
      });
      await rail.click();
      await expect(history).toHaveText('Chat History');
      await expect(panel).toBeVisible();
    }
  });
}
