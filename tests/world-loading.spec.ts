import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { WorldData } from '../src/types';

const manifest = JSON.parse(readFileSync('public/imported/world.json', 'utf8')) as WorldData;
const target = manifest.worlds!.find(w => w.id === 'Aerosmith/aerosmith.world')!;

async function openWorld(page: import('@playwright/test').Page) {
  await page.getByTestId('worlds').click();
  await page.getByTestId('world-search').fill(target.id);
  await page.getByTestId(`world-open-${target.id}`).click();
}

test('new archive world loads on demand; failed download keeps the current room and retries', async ({ page }) => {
  test.setTimeout(90_000);
  let failures = 1;
  await page.route('**' + target.assetUrl, route => failures-- > 0 ? route.fulfill({ status: 503, body: 'temporarily unavailable' }) : route.continue());
  await page.goto('/?play=1');
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await openWorld(page);
  await expect(page.getByTestId('world-load-error')).toBeVisible();
  await expect(page.getByTestId('current-world')).toHaveText('GroundZero');
  await page.getByTestId('world-load-retry').click();
  await expect(page.getByTestId('current-world')).toHaveText(target.name);
  await expect(page.getByTestId('current-room')).toHaveText(target.defaultRoom);
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
  await expect(page.getByTestId('connection-status')).toHaveText('Онлайн');
  await page.screenshot({ path: 'artifacts/aerosmith-world.png' });
  await page.getByTestId('history-back').click();
  await expect(page.getByTestId('current-world')).toHaveText('GroundZero');
  await page.getByTestId('history-forward').click();
  await expect(page.getByTestId('current-world')).toHaveText(target.name);
});

test('returning home cancels a stale world visit before its delayed packet arrives', async ({ page }) => {
  test.setTimeout(90_000);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**' + target.assetUrl, async route => { await gate; await route.continue(); });
  try {
    await page.goto('/?play=1');
    await expect(page.getByTestId('current-room')).toHaveText('Reception');
    await openWorld(page);
    await expect(page.getByTestId('world-loading')).toHaveText('Завантаження світу…');
    await page.getByTestId('home').click();
    await expect(page.getByTestId('world-loading')).toHaveText('Локальний світ відкрито');
    const response = page.waitForResponse(r => r.url().endsWith(target.assetUrl!));
    release(); await response;
    await page.waitForTimeout(300);
    await expect(page.getByTestId('current-room')).toHaveText('Reception');
    await expect(page.getByTestId('current-world')).toHaveText('GroundZero');
  } finally { release(); }
});
