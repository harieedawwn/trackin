import { test, expect } from '@playwright/test';

test.use({
  launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  permissions: ['camera'],
});

test('missing model shows the model error screen', async ({ page }) => {
  await page.route('**/models/hand_landmarker.task', (r) => r.fulfill({ status: 404 }));
  await page.goto('/trackin/');
  await page.click('#btn-start');
  await expect(page.locator('#err-text')).toHaveText('Không tải được mô hình.');
});

test('run screen shows live stats with fake camera', async ({ page }) => {
  await page.goto('/trackin/');
  await page.click('#btn-start');
  await expect(page.locator('#stats')).toContainText('Camera', { timeout: 30000 });
  await page.waitForTimeout(2000);
  const txt = await page.locator('#stats').textContent();
  console.log(txt);
  expect(txt).toMatch(/Tracking [1-9]/);
});
