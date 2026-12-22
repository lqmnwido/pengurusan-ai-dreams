import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import lighthouseConfig from './playwright.config.lighthouse';

/** Uses the disposable authenticated application harness without making model calls. */
export default defineConfig({
  ...lighthouseConfig,
  webServer: (Array.isArray(lighthouseConfig.webServer) ? lighthouseConfig.webServer : []).map(
    (server) => ({
      ...server,
      env: {
        ...server.env,
        OPENAI_API_KEY: 'sk-console-fixture-never-sent',
        APP_TITLE: 'D-ReAMS Pengurusan AI',
        CONFIG_PATH: resolve(__dirname, 'console/config.yaml'),
      },
    }),
  ),
  testDir: 'console',
  outputDir: 'console/.test-results',
  timeout: 120_000,
});
