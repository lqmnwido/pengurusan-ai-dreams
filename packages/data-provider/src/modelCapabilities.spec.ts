import { resolveModelConnection } from './modelCapabilities';

it('recognizes the legacy Ollama endpoint without classifying models by name', () => {
  expect(resolveModelConnection({ name: 'Ollama' })).toBe('ollama');
  expect(resolveModelConnection({ name: 'OLLAMA' })).toBe('ollama');
  expect(resolveModelConnection({ name: 'Local' })).toBe('custom');
});
it('preserves an explicitly configured runtime', () => {
  expect(resolveModelConnection({ name: 'Ollama', modelConnection: 'custom' })).toBe('custom');
  expect(resolveModelConnection({ name: 'Local', modelConnection: 'ollama' })).toBe('ollama');
});
