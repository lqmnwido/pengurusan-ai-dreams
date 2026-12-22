import type { ModelCategory } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';

export const categoryLabels: Record<ModelCategory, TranslationKeys> = {
  text: 'com_ai_category_text',
  vision: 'com_ai_category_vision',
  'speech-recognition': 'com_ai_category_stt',
  diarization: 'com_ai_category_diarization',
  'speech-synthesis': 'com_ai_category_tts',
  ocr: 'com_ai_category_ocr',
  handwriting: 'com_ai_category_htr',
  embedding: 'com_ai_category_embedding',
  reranking: 'com_ai_category_reranking',
  'image-generation': 'com_ai_category_image',
  uncategorized: 'com_ai_category_unknown',
};
