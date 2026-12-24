import express from 'express';
import request from 'supertest';
import type { ApiServiceDraft } from 'librechat-data-provider';
import { applyServiceContract } from './contracts';

const target: ApiServiceDraft = {
  name: 'People',
  agentId: 'agent_people',
  method: 'POST',
  slug: 'people',
  contract: { input: { nama: '', umur: 0, aktif: true }, output: [{ nama: '', jawapan: '' }] },
};
function app(content = '[{"nama":"Ali","jawapan":"Hello"}]', status = 200) {
  const instance = express();
  instance.use(express.json());
  instance.all('/people', (req, res) => {
    applyServiceContract(req, res, target);
    if (res.headersSent) return;
    expect(req.body.model).toBe(target.agentId);
    expect(req.body.stream).toBe(false);
    expect(req.body.messages).toHaveLength(1);
    expect(req.body.messages[0].role).toBe('user');
    expect(req.body.messages[0].content).toContain('"nama":"Ali"');
    res.status(status).json(
      status >= 400
        ? { code: 'AGENT_FORBIDDEN' }
        : {
            choices: [{ message: { content } }],
          },
    );
  });
  return instance;
}
it('returns the configured JSON list without a chat-completion envelope', async () => {
  const response = await request(app())
    .post('/people')
    .send({ nama: 'Ali', umur: 20, aktif: true })
    .expect(200);
  expect(response.body).toEqual([{ nama: 'Ali', jawapan: 'Hello' }]);
});
it('coerces GET query primitives and preserves the selected agent', async () => {
  const response = await request(app())
    .get('/people')
    .query({ nama: 'Ali', umur: '20', aktif: 'true' })
    .expect(200);
  expect(response.body).toEqual([{ nama: 'Ali', jawapan: 'Hello' }]);
});
it.each([
  { nama: 'Ali' },
  { nama: 'Ali', umur: 'twenty', aktif: true },
  { nama: 'Ali', umur: 20, aktif: true, model: 'another-agent' },
])('rejects missing, mistyped or extra input fields', async (body) => {
  const response = await request(app()).post('/people').send(body).expect(400);
  expect(response.body).toEqual({ code: 'API_SERVICE_INPUT_INVALID' });
});
it.each(['private model diagnostics', '[{"nama":"Ali"}]', '[{"nama":123,"jawapan":"Hello"}]'])(
  'rejects invalid model output without disclosing its content',
  async (content) => {
    const response = await request(app(content))
      .post('/people')
      .send({ nama: 'Ali', umur: 20, aktif: true })
      .expect(502);
    expect(response.body).toEqual({ code: 'API_SERVICE_OUTPUT_INVALID' });
  },
);
it('preserves non-success authorization responses', async () => {
  const response = await request(app('', 403))
    .post('/people')
    .send({ nama: 'Ali', umur: 20, aktif: true })
    .expect(403);
  expect(response.body).toEqual({ code: 'AGENT_FORBIDDEN' });
});
