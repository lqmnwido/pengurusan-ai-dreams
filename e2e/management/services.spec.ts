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
    const response = await request.post('/api/agents/v1/agents/translate-it/', {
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
    const invalidInput = await request.post('/api/agents/v1/agents/translate-it/', {
      headers: { Authorization: `Bearer ${credentials.key}` },
      data: { nama: 'Ali' },
    });
    expect(invalidInput.status()).toBe(400);
    expect(await invalidInput.json()).toEqual({ code: 'API_SERVICE_INPUT_INVALID' });
    const structured = await request.post('/api/agents/v1/agents/translate-it/', {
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
