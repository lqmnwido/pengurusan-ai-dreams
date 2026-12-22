import { buildModelProviderWrite } from './modelSettings';
import { detectModelCapabilities } from './detection';

it.each([
  ['Qwen/Qwen2.5-VL-7B-Instruct', 'vision', ['text', 'vision']],
  ['qwen2.5vl:7b', 'vision', ['text', 'vision']],
  ['Qwen/Qwen3-VL-8B-Instruct', 'vision', ['text', 'vision']],
  ['llama3.2-vision:11b', 'vision', ['text', 'vision']],
  ['gpt-4o-mini', 'vision', ['text', 'vision']],
  ['Qwen/Qwen3-8B', 'text', ['text']],
  ['qwen3:8b', 'text', ['text']],
  ['deepseek-r1:14b', 'text', ['text']],
  ['openai/whisper-large-v3', 'speech-recognition', ['speech-recognition']],
  ['Systran/faster-whisper-large-v3', 'speech-recognition', ['speech-recognition']],
  ['pyannote/speaker-diarization-3.1', 'diarization', ['diarization']],
  ['hexgrad/Kokoro-82M', 'speech-synthesis', ['speech-synthesis']],
  ['microsoft/trocr-base-handwritten', 'handwriting', ['handwriting']],
  ['microsoft/trocr-base-printed', 'ocr', ['ocr']],
  ['deepseek-ai/DeepSeek-OCR', 'ocr', ['ocr']],
  ['Qwen/Qwen3-Embedding-8B', 'embedding', ['embedding']],
  ['Qwen/Qwen3-VL-Embedding-8B', 'embedding', ['embedding']],
  ['nomic-embed-text:latest', 'embedding', ['embedding']],
  ['BAAI/bge-reranker-v2-m3', 'reranking', ['reranking']],
  ['Qwen/Qwen3-VL-Reranker-8B', 'reranking', ['reranking']],
  ['black-forest-labs/FLUX.1-dev', 'image-generation', ['image-generation']],
])('recognizes %s without relying on the connection name', (id, category, capabilities) => {
  expect(detectModelCapabilities(id)).toEqual({ category, capabilities, source: 'model-id' });
});

it.each([
  'my-private-model',
  'mywhisper-model',
  'gpt-4o-audio-preview',
  'pyannote/segmentation-3.0',
])('leaves unsupported or ambiguous %s uncategorized', (id) => {
  expect(detectModelCapabilities(id)).toEqual({
    category: 'uncategorized',
    capabilities: [],
    source: 'unknown',
  });
});

it('preserves explicit saved capabilities and chooses a single primary category', () => {
  expect(detectModelCapabilities('private-archive-model', ['vision', 'ocr', 'text'])).toEqual({
    category: 'ocr',
    capabilities: ['vision', 'ocr', 'text'],
    source: 'configured',
  });
});

it('does not persist ID-based guesses as verified metadata when adding a connection', () => {
  const change = buildModelProviderWrite(
    {
      name: 'Shared',
      baseURL: 'http://localhost:8000/v1',
      apiKey: 'local',
      modelConnection: 'vllm',
      fetchModels: false,
      models: [
        { id: 'openai/whisper-large-v3', capabilities: [] },
        { id: 'private-model', capabilities: [] },
      ],
    },
    'absent',
  );
  expect(change.ops[0]).toMatchObject({
    entry: { modelCapabilities: {} },
  });
  expect(change.ops[0]).not.toHaveProperty('entry.modelCapabilities.private-model');
});
