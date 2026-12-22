import { once } from 'node:events';
import { MongoClient } from 'mongodb';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { getAccessToken, requestJson } from '../specs/mock/helpers';
import { applyRuntimeEnv } from '../setup/runtimeEnv';

test('test response stays outside chat and is absent from MongoDB after reload', async ({
  page,
}) => {
  applyRuntimeEnv();
  if (!process.env.MONGO_URI) throw new Error('Missing isolated MongoDB URI');
  const client = new MongoClient(process.env.MONGO_URI);
  const prompt = 'playground-input-49871';
  const output = 'playground-output-27162';
  const requests: string[] = [];
  const provider = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      requests.push(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: output } }] }));
    });
  });
  provider.listen(18842, '127.0.0.1');
  await once(provider, 'listening');
  try {
    await client.connect();
    const db = client.db();
    const counts = () =>
      Promise.all(
        ['messages', 'conversations', 'transactions'].map((name) =>
          db.collection(name).countDocuments(),
        ),
      );
    await page.goto('/ai/testing');
    await page.locator('a[href*="model=llama3"]').first().click({ timeout: 15000 });
    await expect(page).toHaveURL(/ai\/testing\/playground/);
    const before = await counts();
    await page.locator('#test-input').fill(prompt);
    const response = page.waitForResponse((r) => r.url().endsWith('/api/models/test'));
    await page.locator('#test-input').locator('..').locator('button[type=submit]').click();
    expect((await response).status()).toBe(200);
    await expect(page.getByText(output)).toBeVisible();
    expect(requests).toHaveLength(1);
    expect(JSON.parse(requests[0])).toMatchObject({
      store: false,
      messages: [{ role: 'user', content: prompt }],
    });
    await page.reload();
    await expect(page.locator('#test-input')).toHaveValue('');
    await expect(page.getByText(output)).toHaveCount(0);
    const instructions = 'Answer each question in one line.';
    const token = await getAccessToken(page);
    const agent = await requestJson<{ id: string }>(page, {
      path: '/api/agents',
      method: 'POST',
      token,
      body: {
        name: 'Playground fixture',
        provider: 'ollama',
        model: 'llama3.2:3b',
        instructions,
        model_parameters: { temperature: 0.3 },
      },
    });
    await page.goto('/ai/testing/agents');
    await expect(page.getByText('New API service')).toHaveCount(0);
    await page.locator('#test-agent').selectOption(agent.id, { timeout: 12000 });
    await expect(page.getByText('llama3.2:3b', { exact: true })).toBeVisible();
    await page.locator('#test-input').fill(prompt);
    const agentResponse = page.waitForResponse((r) =>
      r.url().endsWith('/api/models/test/agents/' + agent.id),
    );
    await page.locator('#test-input').locator('..').locator('button[type=submit]').click();
    expect((await agentResponse).status()).toBe(200);
    await expect(page.getByText(output)).toBeVisible();
    expect(requests).toHaveLength(2);
    expect(JSON.parse(requests[1])).toMatchObject({
      model: 'llama3.2:3b',
      store: false,
      temperature: 0.3,
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: prompt },
      ],
    });
    await page.reload();
    await expect(page.locator('#test-input')).toHaveValue('');
    await expect(page.getByText(output)).toHaveCount(0);
    expect(await counts()).toEqual(before);
    for (const collection of await db.collections()) {
      const contents = JSON.stringify(await collection.find().toArray());
      expect(contents.includes(prompt), collection.collectionName).toBe(false);
      expect(contents.includes(output), collection.collectionName).toBe(false);
    }
  } finally {
    provider.close();
    await client.close();
  }
});
