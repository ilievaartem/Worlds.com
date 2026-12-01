import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  await page.goto(process.env.BASE_URL ?? 'http://127.0.0.1:5173');
  await page.waitForFunction(() => document.querySelector('[data-testid="viewport"]')?.getAttribute('data-assets-ready') === 'true');
  await page.getByTestId('camera-mode').click();
  await page.getByTestId('minimap-toggle').click();
  await page.screenshot({ path: 'artifacts/v04-third-person-minimap.png' });
  await page.getByTestId('people').click();
  await page.getByTestId('people-search').fill('GroundZero');
  await page.screenshot({ path: 'artifacts/v04-directory.png' });
  await page.getByTestId('close-dialog').click();
  await page.getByTestId('settings').click();
  await page.screenshot({ path: 'artifacts/v04-camera-settings.png' });
  await page.getByTestId('close-dialog').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'artifacts/v04-mobile.png' });
  console.log('Saved v0.4 desktop, directory, settings and mobile screenshots.');
} finally { await browser.close(); }
