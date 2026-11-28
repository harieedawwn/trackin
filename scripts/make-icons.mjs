// Renders public/favicon.svg into the PNG icon set + favicon.ico (PNG-in-ICO). Needs Playwright's Chromium.
// Usage: PW_CHROMIUM=/path/to/chromium node scripts/make-icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/favicon.svg', 'utf8');
mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
async function png(size, pad = 0) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const inner = Math.round(size * (1 - 2 * pad));
  const off = Math.round((size - inner) / 2);
  const data = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  await page.setContent(`<body style="margin:0;background:#0d0b0a"><img src="${data}" style="position:absolute;left:${off}px;top:${off}px;width:${inner}px;height:${inner}px"></body>`);
  await page.waitForFunction(() => document.images[0].complete);
  const buf = await page.screenshot({ type: 'png' });
  await page.close();
  return buf;
}
writeFileSync('public/icons/icon-192.png', await png(192));
writeFileSync('public/icons/icon-512.png', await png(512));
writeFileSync('public/icons/maskable-512.png', await png(512, 0.1)); // 10% safe-zone padding
writeFileSync('public/icons/apple-touch-icon.png', await png(180));
const f32 = await png(32);
const head = Buffer.alloc(22);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
head[6] = 32; head[7] = 32; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
head.writeUInt32LE(f32.length, 14); head.writeUInt32LE(22, 18);
writeFileSync('public/favicon.ico', Buffer.concat([head, f32]));
await browser.close();
