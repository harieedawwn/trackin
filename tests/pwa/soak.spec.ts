// 5-minute demo-mode soak on the production build. Opt-in: SOAK=1 (SOAK_MS to shorten).
import { test, expect } from '@playwright/test';

test.use({
  launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] },
});

test('demo soak: stable JS heap, no errors', async ({ page }) => {
  test.skip(!process.env.SOAK, 'set SOAK=1');
  const ms = Number(process.env.SOAK_MS ?? 300000);
  test.setTimeout(ms + 120000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/trackin/?demo');
  await page.waitForTimeout(5000);
  const heap = async () => page.evaluate(() => (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1e6);
  const cdp = await page.context().newCDPSession(page);
  const gc = async () => { await cdp.send('HeapProfiler.collectGarbage'); };
  await gc(); const start = await heap();
  const samples: number[] = [];
  const t0 = Date.now(); let i = 0;
  while (Date.now() - t0 < ms) {
    // keep the fire burning: press, drag, release
    const x = 200 + (i % 5) * 100, y = 300 + (i % 3) * 60;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 150, { steps: 8 }); await page.mouse.up();
    await page.waitForTimeout(6000); i++;
    if (i % 5 === 0) { await gc(); samples.push(await heap()); }
  }
  await gc(); const end = await heap();
  console.log(`heap start ${start.toFixed(1)} MB, end ${end.toFixed(1)} MB, samples ${samples.map((s) => s.toFixed(1)).join(' ')}`);
  expect(end - start).toBeLessThan(15);
  expect(errors).toEqual([]);
});
