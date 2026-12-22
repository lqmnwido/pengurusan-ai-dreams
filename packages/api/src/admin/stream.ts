/** Read newline-delimited JSON without accepting an unbounded partial frame. */
export async function* readModelStream(
  stream: ReadableStream<Uint8Array>,
  maxFrameBytes: number,
): AsyncGenerator<unknown> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const chunk = await reader.read();
      buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      if (chunk.done && buffer.trim()) {
        lines.push(buffer);
        buffer = '';
      }
      for (const line of lines) {
        if (Buffer.byteLength(line) > maxFrameBytes) throw new Error('MODEL_FRAME_TOO_LARGE');
        if (line.trim()) yield JSON.parse(line);
      }
      if (Buffer.byteLength(buffer) > maxFrameBytes) throw new Error('MODEL_FRAME_TOO_LARGE');
      if (chunk.done) return;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
