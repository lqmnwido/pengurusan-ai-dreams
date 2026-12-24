import { expect, test } from '@playwright/test';
import { getAccessToken, requestJson } from '../specs/mock/helpers';

test('keeps an API service live during edits and releases its route after unpublishing', async ({
  page,
  request,
}) => {
  await page.goto('/c/new');
  const token = await getAccessToken(page);
  const agent = await requestJson<{ id: string }>(page, {
    token,
    path: '/api/agents',
    method: 'POST',
    body: {
      name: 'Service test',
      provider: 'Mock Provider A',
      model: 'mock-model-a',
      model_parameters: {},
    },
  });
  await page.goto('/ai/configuration/services?agent=' + encodeURIComponent(agent.id));
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('switch', { name: 'Full CRUD' }).click();
  await page.getByRole('switch', { name: 'Structured JSON contract' }).click();
  await page.getByLabel('Service name', { exact: true }).fill('Translation');
  await page.getByLabel('Route name', { exact: true }).fill('translate-it');
  await click('Save draft');
  await click('Publish');
  await expect(page.getByText('Published', { exact: true })).toBeVisible();
  const credentials = await requestJson<{ id: string; key: string }>(page, {
    token,
    path: '/api/api-keys',
    method: 'POST',
    body: { name: 'Service lifecycle verification' },
  });
  try {
    const response = await request.post('/api/v1/agents/translate-it/', {
      headers: { Authorization: `Bearer ${credentials.key}` },
      data: { messages: [{ role: 'user', content: 'Hello' }], stream: false },
    });
    expect(response.status()).toBe(200);
    const result: { choices: Array<{ message: { content: string } }> } = await response.json();
    expect(result.choices[0].message.content.length).toBeGreaterThan(0);
    await click('Edit draft');
    await page.getByRole('switch', { name: 'Structured JSON contract' }).click();
    await page
      .getByLabel('Input JSON', { exact: true })
      .fill(JSON.stringify({ nama: '', apa: '', siapa: '' }));
    await page
      .getByLabel('Output JSON list', { exact: true })
      .fill(JSON.stringify([{ jawapan: '' }]));
    await click('Save draft');
    await click('Publish');
    await page.reload();
    await page.getByText('Example request').click();
    await expect(page.getByText('Output JSON list', { exact: true })).toBeVisible();
    const invalidInput = await request.post('/api/v1/agents/translate-it/', {
      headers: { Authorization: `Bearer ${credentials.key}` },
      data: { nama: 'Ali' },
    });
    expect(invalidInput.status()).toBe(400);
    expect(await invalidInput.json()).toEqual({ code: 'API_SERVICE_INPUT_INVALID' });
    const structured = await request.post('/api/v1/agents/translate-it/', {
      headers: { Authorization: `Bearer ${credentials.key}` },
      data: { nama: 'Ali', apa: 'Hello', siapa: 'Team' },
    });
    // The mock provider deliberately emits plain text; it must not masquerade as a JSON list.
    expect(structured.status()).toBe(502);
    expect(await structured.json()).toEqual({ code: 'API_SERVICE_OUTPUT_INVALID' });
  } finally {
    await request.delete('/api/api-keys/' + encodeURIComponent(credentials.id), {
      headers: { Authorization: `Bearer ${token}` },
    });
  }
  await click('Edit draft');
  await page.getByLabel('Route name', { exact: true }).fill('translation');
  await click('Save draft');
  await expect(page.getByText('Unpublished changes')).toBeVisible();
  await page.getByText('Example request').click();
  await expect(page.locator('pre code').filter({ hasText: 'AGENT_API_KEY' })).toContainText(
    '/translate-it/',
  );
  await click('Unpublish');
  await click('Delete');
  await click('Confirm');
  await expect(page.getByText('Draft deleted.')).toBeVisible();
});

test('configures all CRUD endpoints once and serves the canonical public URL', async ({
  page,
  request,
}) => {
  await page.goto('/c/new');
  const token = await getAccessToken(page);
  const agent = await requestJson<{ id: string }>(page, {
    token,
    path: '/api/agents',
    method: 'POST',
    body: {
      name: 'CRUD assistant',
      provider: 'Mock Provider A',
      model: 'mock-model-a',
      model_parameters: {},
    },
  });
  await page.goto('/ai/configuration/services?agent=' + encodeURIComponent(agent.id));
  await expect(page.getByRole('switch', { name: 'Full CRUD', exact: true })).toBeChecked();
  await expect(page.getByRole('combobox', { name: /HTTP method/ })).toHaveCount(0);
  await page.getByLabel('Service name', { exact: true }).fill('People CRUD');
  await page.getByLabel('Route name', { exact: true }).fill('people-crud');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('/agents/people-crud/', { exact: true })).toBeVisible();
  await page.getByText('Example request', { exact: true }).click();
  await expect(page.getByText('Created record response', { exact: true })).toBeVisible();
  const key = await requestJson<{ id: string; key: string }>(page, {
    token,
    path: '/api/api-keys',
    method: 'POST',
    body: { name: 'CRUD endpoint verification' },
  });
  const headers = { Authorization: `Bearer ${key.key}` };
  try {
    const response = await request.get('/api/v1/agents/people-crud/', { headers });
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ items: [], total: 0 });
    const legacy = await request.get('/api/agents/v1/agents/people-crud/', { headers });
    expect(legacy.status()).toBe(200);
    const id = '666a4b81-9ec7-4e97-99f7-740a0e40e25a';
    const update = await request.put('/api/v1/agents/people-crud/' + id, {
      headers,
      data: {
        revision: 1,
        input: { nama: '', apa: '', siapa: '' },
        output: [{ nama: '', jawapan: '' }],
      },
    });
    expect(update.status()).toBe(409);
    const removed = await request.delete('/api/v1/agents/people-crud/' + id + '?revision=1', {
      headers,
    });
    expect(removed.status()).toBe(409);
    const rejected = await request.get('/api/v1/agents/people-crud/');
    expect(rejected.status()).toBe(401);
  } finally {
    await request.delete('/api/api-keys/' + key.id, {
      headers: { Authorization: `Bearer ${token}` },
    });
  }
});
