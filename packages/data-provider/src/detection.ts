import type { ModelCapability } from './modelCapabilities';

export type ModelCategory = ModelCapability | 'uncategorized';
export type ModelDetection = {
  capabilities: ModelCapability[];
  category: ModelCategory;
  source: 'configured' | 'model-id' | 'unknown' | 'server';
};

const priority: ModelCapability[] = [
  'handwriting',
  'ocr',
  'diarization',
  'speech-recognition',
  'speech-synthesis',
  'embedding',
  'reranking',
  'image-generation',
  'vision',
  'text',
];

/** Conservative family recognition; an unrecognized ID is never assumed to be chat-capable. */
const families: { pattern: RegExp; capabilities: ModelCapability[] }[] = [
  { pattern: /(?:^|[/_-])(?:trocr)[^/]*handwritten(?:[-_:/.]|$)/i, capabilities: ['handwriting'] },
  {
    pattern:
      /(?:^|[/_-])(?:paddleocr|deepseek-ocr|got-ocr|dots\.ocr|trocr[^/]*printed)(?:[-_:/.]|$)/i,
    capabilities: ['ocr'],
  },
  {
    pattern: /(?:^|[/_-])(?:whisper|distil-whisper|faster-whisper|canary)(?:[-_:/.]|$)/i,
    capabilities: ['speech-recognition'],
  },
  {
    pattern: /(?:^|[/_-])(?:speaker-diarization)(?:[-_:/.]|$)/i,
    capabilities: ['diarization'],
  },
  {
    pattern: /(?:^|[/_-])(?:kokoro|xtts|bark|speecht5_tts|piper|tts)(?:[-_:/.]|$)/i,
    capabilities: ['speech-synthesis'],
  },
  {
    pattern: /(?:^|[/_-])(?:rerank(?:er)?|bge-reranker|qwen3(?:-vl)?-reranker)(?:[-_:/.]|$)/i,
    capabilities: ['reranking'],
  },
  {
    pattern:
      /(?:^|[/_-])(?:text-embedding|nomic-embed|mxbai-embed|embeddinggemma|all-minilm|bge-(?:small|base|large|m3)|e5-(?:small|base|large)|qwen3(?:-vl)?-embedding)(?:[-_:/.]|$)/i,
    capabilities: ['embedding'],
  },
  {
    pattern: /(?:^|[/_-])(?:flux|stable-diffusion|sdxl|dall-e|gpt-image)(?:[-_:/.]|$)/i,
    capabilities: ['image-generation'],
  },
  {
    pattern:
      /(?:^|[/_-])(?:qwen(?:2(?:\.5)?|3)(?:[.-]?[\d]+[bk])?-?vl|llava|llama[.-]?3[.-]?2-vision|llama-3\.2-[\d]+b-vision|pixtral|moondream|internvl[\d.]*)/i,
    capabilities: ['text', 'vision'],
  },
  {
    pattern: /^(?:gpt-4o(?:-mini)?|gpt-4\.1(?:-mini|-nano)?)(?:-\d{4}-\d{2}-\d{2})?$/i,
    capabilities: ['text', 'vision'],
  },
  {
    pattern:
      /(?:^|[/_-])(?:qwen(?:2(?:\.5)?|3)(?:[.-][\d]+)?(?:-(?:coder|math|instruct))?|llama(?:[.-]?[\d]+)?|mistral|mixtral|gemma(?:[\d]+)?|deepseek-(?:r1|v[\d]+)|phi-[\d.]+)(?:[-_:/.]|$)/i,
    capabilities: ['text'],
  },
  {
    pattern: /^(?:gpt-3\.5-turbo|gpt-4(?:-turbo)?)(?:-\d{4}(?:-\d{2}-\d{2})?)?$/i,
    capabilities: ['text'],
  },
];

export function detectModelCapabilities(
  id: string,
  configured?: ModelCapability[],
): ModelDetection {
  const capabilities = configured?.length
    ? [...new Set(configured)]
    : [...(families.find((family) => family.pattern.test(id.trim()))?.capabilities ?? [])];
  let source: ModelDetection['source'] = 'unknown';
  if (capabilities.length) source = 'model-id';
  if (configured?.length) source = 'configured';
  return {
    capabilities,
    category: priority.find((category) => capabilities.includes(category)) ?? 'uncategorized',
    source,
  };
}
