import { capabilitiesFromMetadata, modelDetectionConfigSchema } from './metadata';

it.each([
  [{ capabilities: ['completion', 'vision', 'tools'] }, ['text', 'vision']],
  [{ pipeline_tag: 'automatic-speech-recognition' }, ['speech-recognition']],
  [{ model_type: { embedding: {} } }, ['embedding']],
  [{ pipeline_tag: 'feature-extraction' }, ['embedding']],
  [
    { architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } },
    ['vision', 'text'],
  ],
  [{ id: 'whisper', capabilities: ['tools', 'thinking'] }, []],
  [{ id: 'llava', task: 'unknown' }, []],
])('reads explicit metadata %j without interpreting aliases', (metadata, expected) => {
  expect(capabilitiesFromMetadata(metadata)).toEqual(expected);
});
it('keeps discovery bounded and configurable', () => {
  expect(modelDetectionConfigSchema.parse({})).toEqual({
    enabled: true,
    timeoutMs: 5000,
    concurrency: 4,
    maxModels: 100,
    maxResponseBytes: 2097152,
  });
  expect(modelDetectionConfigSchema.safeParse({ maxModels: 0 }).success).toBe(false);
});
