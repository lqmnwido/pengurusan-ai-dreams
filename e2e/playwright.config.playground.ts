import path from 'node:path';
import { defineConfig } from '@playwright/test';
import mockConfig from './playwright.config.mock';

const servers = (Array.isArray(mockConfig.webServer) ? mockConfig.webServer : []).filter((server) =>
  server.command.endsWith('start-server.js'),
);
if (servers.length !== 1) throw new Error('The playground test requires a single isolated server.');
export default defineConfig({
  ...mockConfig,
  testDir: 'playground',
  outputDir: 'playground/.test-results',
  retries: 0,
  reporter: [['line']],
  webServer: servers.map((server) => ({
    ...server,
    env: {
      ...server.env,
      CONFIG_PATH: path.resolve(__dirname, 'playground/librechat.yaml'),
      ENDPOINTS: 'custom,agents',
      CHECK_BALANCE: 'false',
      OPENAI_MODERATION: 'false',
      E2E_USE_MEMORY_MONGO: 'true',
    },
  })),
});
