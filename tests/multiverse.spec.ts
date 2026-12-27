import { test, expect, type Page } from '@playwright/test';
import type { WorldData } from '../src/types';

async function ready(page: Page) {
  await page.goto('/?play=1');
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
  await expect(page.getByTestId('connection-status')).toHaveText('Онлайн');
}
async function visit(page: Page, path: string) {
  await page.getByTestId('worlds').click();
  await page.getByTestId('world-search').fill(path);
  await page.getByTestId(`world-open-${path}`).click();
  await expect(page.getByTestId('world-loading')).toHaveText('Локальний світ відкрито');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
}
async function name(page: Page, value: string) {
  await page.getByTestId('avatar').click();
  await page.getByTestId('profile-name-input').fill(value);
  await page.getByTestId('save-profile').click();
}

test('original inter-world portal, cross-world history and catalogue navigation work', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await ready(page);
  await page.getByTestId('room-AvatarEnter').click();
  await page.getByTestId('portals').click();
  await expect(page.getByTestId('portal-278')).toBeEnabled();
  await page.getByTestId('portal-278').click();
  await expect(page.getByTestId('current-world')).toHaveText('Avatar Gallery');
  await expect(page.getByTestId('current-room')).toHaveText('ENTRANCEhallway');
  await expect(page.getByTestId('room-list').locator('button')).toHaveCount(29);
  await page.getByTestId('history-back').click();
  await expect(page.getByTestId('current-world')).toHaveText('GroundZero');
  await expect(page.getByTestId('current-room')).toHaveText('AvatarEnter');
  await page.getByTestId('history-forward').click();
  await expect(page.getByTestId('current-world')).toHaveText('Avatar Gallery');
  await page.getByTestId('bookmark-current').click();
  await page.getByTestId('home').click();
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await page.getByTestId('bookmarks').click();
  await page.getByTestId('info-dialog').getByRole('button', { name: 'ENTRANCEhallway', exact: true }).click();
  await expect(page.getByTestId('current-world')).toHaveText('Avatar Gallery');
  await page.getByTestId('worlds').click();
  await page.getByTestId('world-search').fill('Atlantis');
  await page.screenshot({ path: 'artifacts/world-catalog.png' });
  await page.getByTestId('world-open-Atlantis/atlantis.world').click();
  await expect(page.getByTestId('current-world')).toHaveText('Atlantis');
  await expect(page.getByTestId('current-room')).toHaveText('Main');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
  await page.screenshot({ path: 'artifacts/atlantis-world.png' });
  expect(errors).toEqual([]);
});

test('original MIDI music decodes, plays, changes volume and pauses through explicit controls', async ({ page, request }) => {
  test.setTimeout(90_000);
  await ready(page);
  await visit(page, 'AvatarGallery/avatar.world');
  await page.getByTestId('settings').click();
  await expect(page.locator('.settings-panel')).toHaveAttribute('data-world','AvatarGallery/avatar.world');
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('sound-toggle').click();
  const options = await page.getByTestId('music-track').locator('option').evaluateAll(nodes => nodes.map(n => ({ text: n.textContent, value: (n as HTMLOptionElement).value })));
  const track = options.find(o => o.text?.toLowerCase().endsWith('.mid'))!;
  expect(track).toBeTruthy();
  const response = await request.get(track.value);
  expect(response.status()).toBe(200);
  expect((await response.body()).subarray(0, 4).toString()).toBe('RIFF');
  await page.getByTestId('music-track').selectOption(track.value);
  await page.getByTestId('music-play').click();
  await expect.poll(() => page.getByTestId('world-music').evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 20_000 }).toBeGreaterThan(.1);
  await page.getByTestId('sound-volume').focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.getByTestId('world-music').evaluate((a: HTMLAudioElement) => a.volume)).toBeCloseTo(.25);
  await page.getByTestId('music-play').click();
  await expect.poll(() => page.getByTestId('world-music').evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
  await page.screenshot({ path: 'artifacts/audio-settings.png' });
  await page.getByTestId('sound-toggle').click();
  await page.getByTestId('close-dialog').click();
  await page.getByTestId('home').click();
  await expect(page.getByTestId('world-music')).not.toHaveAttribute('src', /\S/);
});

test('emoji, resizable chat and a persistent local ignore list work with another browser', async ({ browser }) => {
  test.setTimeout(100_000);
  const first = await browser.newContext(), second = await browser.newContext();
  try {
    const alice = await first.newPage(), bob = await second.newPage();
    await ready(alice); await name(alice, 'Emoji Alice');
    await ready(bob); await name(bob, 'Reader Bob');
    const resizedHeight=String(Math.min(400,Number(await bob.getByTestId('chat-resize').getAttribute('aria-valuenow'))+40));
    await bob.getByTestId('chat-resize').focus();
    await bob.keyboard.press('ArrowUp');
    await bob.keyboard.press('ArrowUp');
    await expect(bob.getByTestId('chat-resize')).toHaveAttribute('aria-valuenow', resizedHeight);
    await alice.getByTestId('emoji-toggle').click();
    await alice.getByTestId('emoji-0').click();
    await expect(alice.getByTestId('chat-input')).toHaveValue('🙂');
    await alice.getByTestId('chat-send').click();
    await expect(bob.getByTestId('chat-messages')).toContainText('🙂');
    await bob.getByTestId('online-users-toggle').click();
    await bob.getByTestId('mute-Emoji Alice').click();
    const secret = `Muted locally ${Date.now()}`;
    await alice.getByTestId('chat-input').fill(secret);
    await alice.getByTestId('chat-send').click();
    await expect(alice.getByTestId('chat-messages')).toContainText(secret);
    await expect(bob.getByTestId('chat-messages')).not.toContainText(secret);
    await bob.reload();
    await expect(bob.getByTestId('chat-resize')).toHaveAttribute('aria-valuenow', resizedHeight);
    await expect(bob.getByTestId('chat-messages')).not.toContainText(secret);
    await bob.getByTestId('settings').click();
    await bob.getByTestId('unmute-Emoji Alice').click();
    await bob.getByTestId('close-dialog').click();
    await expect(bob.getByTestId('chat-messages')).toContainText(secret);
    await visit(alice, 'GroundZero14/groundzero.world');
    const elsewhere = `Another world ${Date.now()}`;
    await alice.getByTestId('chat-input').fill(elsewhere);
    await alice.getByTestId('chat-send').click();
    await expect(alice.getByTestId('chat-messages')).toContainText(elsewhere);
    await expect(bob.getByTestId('chat-messages')).not.toContainText(elsewhere);
  } finally { await first.close(); await second.close(); }
});

test('every prepared world opens its original default room without renderer errors', async ({ page, request }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const data = await (await request.get('/imported/world.json')).json() as WorldData;
  await ready(page);
  for (const world of (data.worlds ?? []).filter(w => w.baseline ?? w.eager !== false)) {
    await visit(page, world.id);
    await expect(page.getByTestId('current-world')).toHaveText(world.name);
    await expect(page.getByTestId('current-room')).toHaveText(world.defaultRoom);
    await expect.poll(async () => Number((await page.getByTestId('render-stats').innerText()).replace(/\s/g,'').match(/^\d+/)?.[0] ?? 0)).toBeGreaterThan(0);
    await page.getByTestId('world-canvas').focus();
    await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(300); await page.keyboard.up('ArrowLeft');
  }
  expect(errors).toEqual([]);
});
