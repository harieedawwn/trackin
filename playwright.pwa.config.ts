// Runs against the production build (`vite preview`): service worker, offline load, soak.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/pwa',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4173' } }],
  webServer: { command: 'npm run build && npx vite preview --port 4173', url: 'http://localhost:4173/trackin/', reuseExistingServer: true, timeout: 120000 },
});
