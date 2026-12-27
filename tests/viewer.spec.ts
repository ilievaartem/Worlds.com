import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page) {
  await page.goto('/?play=1');
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await expect(page.getByTestId('world-canvas')).toBeVisible();
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
  await expect(page.getByTestId('render-stats')).not.toContainText('· 0 FPS');
  await expect.poll(async () => {
    const value = await page.getByTestId('render-stats').innerText();
    return parseInt(value.split('трикутників')[0].replace(/[^0-9]/g, ''), 10);
  }).toBeGreaterThan(0);
}

test('original Ground Zero renders without JavaScript or resource errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
  await ready(page);
  await expect(page.getByTestId('room-list').locator('button')).toHaveCount(25);
  await page.screenshot({ path: 'artifacts/reception-desktop.png' });
  expect(errors).toEqual([]);
});

test('room search, empty search, switching and home work', async ({ page }) => {
  await ready(page);
  await page.getByTestId('room-search').fill('nothing-here-123');
  await expect(page.getByText('Кімнату не знайдено')).toBeVisible();
  await page.getByTestId('room-search').fill('ChatHall');
  await page.getByTestId('room-ChatHall').click();
  await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
  await page.screenshot({ path: 'artifacts/chathall-desktop.png' });
  await page.getByTestId('home').click();
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await page.getByTestId('room-search').fill('');
  await expect(page.getByTestId('room-list').locator('button')).toHaveCount(25);
});

test('keyboard movement, mouse look, reset and render controls work', async ({ page }) => {
  await ready(page);
  const origin = await page.getByTestId('coordinates').innerText();
  const canvas = page.getByTestId('world-canvas');
  await canvas.focus();
  await page.keyboard.down('KeyD');
  await expect.poll(() => page.getByTestId('coordinates').innerText()).not.toBe(origin);
  await page.keyboard.up('KeyD');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 180, box.y + box.height / 2 + 30, { steps: 15 });
  await page.mouse.up();
  await page.screenshot({ path: 'artifacts/reception-moved.png' });
  await page.getByTestId('reset-camera').click();
  await expect(page.getByTestId('coordinates')).toHaveText(origin);
  await page.getByTestId('wireframe').click();
  await expect(page.getByTestId('wireframe')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: 'artifacts/wireframe.png' });
  await page.getByTestId('wireframe').click();
  await expect(page.getByTestId('wireframe')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('pixelated').click();
  await expect(page.getByTestId('pixelated')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('pixelated').click();
  await expect(page.getByTestId('pixelated')).toHaveAttribute('aria-pressed', 'true');
});

test('map, help, report details and report download work', async ({ page }) => {
  await ready(page);
  await page.getByTestId('map').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(() => page.locator('.original-map').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await page.screenshot({ path: 'artifacts/map.png' });
  await page.getByTestId('close-dialog').click();
  await page.getByTestId('help').click();
  await expect(page.getByText('Керування світом', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'artifacts/help.png' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByTestId('report').click();
  await page.getByTestId('import-issues-toggle').click();
  await expect(page.getByTestId('import-issues')).toHaveAttribute('open', '');
  await page.screenshot({ path: 'artifacts/import-report.png' });
  const downloading = page.waitForEvent('download');
  await page.getByTestId('download-report').click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('worlds-import-report.json');
  await page.getByTestId('close-dialog').click();
  await page.getByTestId('import-details').click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('small viewport fits, room drawer works and held movement stops on release', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const fit = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth <= innerWidth,
    y: document.documentElement.scrollHeight <= innerHeight,
  }));
  expect(fit).toEqual({ x: true, y: true });
  await page.screenshot({ path: 'artifacts/reception-mobile.png' });
  await page.getByTestId('toggle-rooms').click();
  await expect(page.getByTestId('room-search')).toBeVisible();
  await page.getByTestId('room-search').fill('AvatarEnter');
  await page.getByTestId('room-AvatarEnter').click();
  await expect(page.getByTestId('current-room')).toHaveText('AvatarEnter');
  await page.getByTestId('home').click();
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  const origin = await page.getByTestId('coordinates').innerText();
  const button = page.getByTestId('move-KeyW');
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => page.getByTestId('coordinates').innerText()).not.toBe(origin);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const released = await page.getByTestId('coordinates').innerText();
  await page.waitForTimeout(500);
  await expect(page.getByTestId('coordinates')).toHaveText(released);
  await page.getByTestId('reset-camera').click();
  await expect(page.getByTestId('coordinates')).toHaveText(origin);
  await page.screenshot({ path: 'artifacts/avatar-mobile.png' });
});

test('missing import shows actionable instructions and retry recovers', async ({ page }) => {
  await page.route('**/imported/world.json', route => route.fulfill({ status: 404, body: 'missing' }));
  await page.goto('/?play=1');
  await expect(page.getByRole('heading', { name: 'Потрібні ресурси світу' })).toBeVisible();
  await expect(page.getByText('docker compose --profile tools run --rm importer', { exact: true })).toBeVisible();
  await page.unroute('**/imported/world.json');
  await page.getByTestId('retry-import').click();
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
});

test('all imported rooms can be explored without renderer errors', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await ready(page);
  const rooms = await page.getByTestId('room-list').locator('button').allTextContents();
  await page.getByTestId('room-search').fill('');
  for (const label of rooms) {
    const name = label.replace('◇', '').replace(/тут$/, '').trim();
    await page.getByTestId(`room-${name}`).click();
    await expect(page.getByTestId('current-room')).toHaveText(name);
    await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
    await page.getByTestId('world-canvas').focus();
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(1200);
    await page.keyboard.up('ArrowLeft');
  }
  await page.getByTestId('room-Auditorium').click();
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
  await page.screenshot({ path: 'artifacts/auditorium-desktop.png' });
  expect(errors).toEqual([]);
});
