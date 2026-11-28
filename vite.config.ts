import { defineConfig, type Plugin } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { serviceWorker } from './scripts/sw-plugin';

// Inlines tools/web-ui-kit/boot.js as the first script in <head> (required by the kit).
function inlineBoot(): Plugin {
  return {
    name: 'inline-boot',
    transformIndexHtml: (html) =>
      html.replace('<!--BOOT-->', '<script>' + readFileSync('tools/web-ui-kit/boot.js', 'utf8') + '</script>'),
  };
}

export default defineConfig({
  base: '/trackin/',
  plugins: [inlineBoot(), serviceWorker()],
  build: {
    rollupOptions: { input: { main: 'index.html', lab: 'lab.html' } },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
