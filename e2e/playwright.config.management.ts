import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import mockConfig from './playwright.config.mock';
import { getE2EUser } from './setup/user';

const configPath = path.resolve(__dirname, '.generated/librechat.management.yaml');
const source = fs.readFileSync(path.resolve(__dirname, '.generated/librechat.e2e.yaml'), 'utf8');
fs.writeFileSync(
  configPath,
  `${source.replace('interface:\n', 'interface:\n  apiServices: true\n')}\nknowledgeBase:\n  enabled: true\n`,
);
const servers = Array.isArray(mockConfig.webServer) ? mockConfig.webServer : [];
export default defineConfig({
  ...mockConfig,
  testDir: 'management',
  outputDir: 'management/.test-results',
  retries: 0,
  reporter: 'line',
  timeout: 90_000,
  webServer: servers.map((server) =>
    server.command.endsWith('start-server.js')
      ? {
          ...server,
          env: {
            ...server.env,
            CONFIG_PATH: configPath,
            E2E_USE_MEMORY_MONGO: 'true',
            admin_ai: getE2EUser().email,
            admin_ai_user_id: '',
          },
        }
      : server,
  ),
});
