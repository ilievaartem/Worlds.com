import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page) {
  await page.goto('/?play=1');
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready', 'true');
  await expect(page.getByTestId('connection-status')).toHaveText('Онлайн');
}

async function profile(page: Page, name: string, avatar = 'penguin') {
  await page.getByTestId('avatar').click();
  await page.getByTestId('profile-name-input').fill(name);
  await page.getByTestId(`select-avatar-${avatar}`).click();
  await page.getByTestId('save-profile').click();
  await expect(page.getByTestId('profile-name')).toHaveText(name);
}

test('portal windows render and walking back through a paired opening preserves navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await ready(page);
  await expect.poll(async () => Number(await page.getByTestId('viewport').getAttribute('data-portal-views'))).toBeGreaterThan(0);
  await page.screenshot({ path: 'artifacts/portal-windows.png' });
  await page.getByTestId('portals').click();
  await page.screenshot({ path: 'artifacts/portal-list.png' });
  await page.getByTestId('portal-174').click();
  await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
  await page.getByTestId('world-canvas').focus();
  await page.waitForTimeout(450); // Exit cooldown must elapse before crossing back.
  await page.keyboard.down('KeyS');
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await page.keyboard.up('KeyS');
  await page.getByTestId('history-back').click();
  await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
  await page.getByTestId('history-forward').click();
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  expect(errors).toEqual([]);
});

test('avatar selection persists, bookmarks navigate and animation controls toggle', async ({ page }) => {
  await ready(page);
  await profile(page, 'Explorer QA', 'bear');
  await page.getByTestId('avatar').click();
  await expect.poll(() => page.locator('.avatar-grid img').evaluateAll(images => images.every(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await page.screenshot({ path: 'artifacts/avatar-gallery.png' });
  await page.getByTestId('close-dialog').click();
  await page.getByTestId('bookmark-current').click();
  await expect(page.getByTestId('bookmark-current')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('room-ChatHall').click();
  await page.getByTestId('bookmarks').click();
  await page.getByTestId('bookmark-790').click();
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await page.getByTestId('animations').click();
  await expect(page.getByTestId('animations')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('animations').click();
  await page.getByTestId('walking').click();
  await expect(page.getByTestId('walking')).toHaveText('Політ');
  await page.getByTestId('walking').click();
  await page.reload();
  await expect(page.getByTestId('profile-name')).toHaveText('Explorer QA');
  await page.getByTestId('avatar').click();
  await expect(page.getByTestId('select-avatar-bear')).toHaveAttribute('aria-pressed', 'true');
});

test('two independent browsers see avatars and exchange public and private room messages', async ({ browser, request }) => {
  test.setTimeout(90_000);
  // Keep the three independent WebGL contexts within the software GPU budget.
  const options={viewport:{width:960,height:680}};
  const first = await browser.newContext(options), second = await browser.newContext(options), third = await browser.newContext(options);
  try {
    const alice = await first.newPage(), bob = await second.newPage(), carol = await third.newPage();
    await ready(alice); await profile(alice, 'Alice QA', 'penguin');
    await ready(bob); await profile(bob, 'Bob QA', 'bear');
    await ready(carol); await profile(carol, 'Carol QA', 'bird');
    await alice.getByTestId('online-users-toggle').click();
    await bob.getByTestId('online-users-toggle').click();
    await expect(alice.getByTestId('player-Bob QA')).toBeVisible();
    await expect(bob.getByTestId('player-Alice QA')).toBeVisible();
    const publicText = `Hello from Alice ${Date.now()}`;
    await alice.getByTestId('chat-input').fill(publicText);
    await alice.getByTestId('chat-send').click();
    await expect(bob.getByTestId('chat-messages')).toContainText(publicText);
    await expect(carol.getByTestId('chat-messages')).toContainText(publicText);
    await alice.getByTestId('whisper-Bob QA').click();
    const privateText = `Private to Bob ${Date.now()}`;
    await alice.getByTestId('chat-input').fill(privateText);
    await alice.getByTestId('chat-send').click();
    await expect(bob.getByTestId('chat-messages')).toContainText(privateText);
    await expect(carol.getByTestId('chat-messages')).not.toContainText(privateText);
    await alice.getByTestId('world-canvas').focus();
    await alice.keyboard.down('KeyW');
    await alice.waitForTimeout(850);
    await alice.keyboard.up('KeyW');
    await alice.getByTestId('gesture-wave').click();
    await expect.poll(async () => Number(await bob.getByTestId('viewport').getAttribute('data-peers'))).toBeGreaterThanOrEqual(2);
    await bob.screenshot({ path: 'artifacts/multiplayer-chat.png' });
    const { rooms } = await (await request.get('/api/rooms')).json();
    expect(rooms.find((r: { name: string }) => r.name === 'Reception').online).toBeGreaterThanOrEqual(3);
    await alice.getByTestId('room-ChatHall').click();
    await expect(bob.getByTestId('player-Alice QA')).not.toBeVisible();
    const otherRoomText = `In a different room ${Date.now()}`;
    await alice.getByTestId('chat-input').fill(otherRoomText);
    await alice.getByTestId('chat-send').click();
    await expect(alice.getByTestId('chat-messages')).toContainText(otherRoomText);
    await expect(bob.getByTestId('chat-messages')).not.toContainText(otherRoomText);
    await bob.reload();
    await expect(bob.getByTestId('chat-messages')).toContainText(publicText);
    await expect(bob.getByTestId('chat-messages')).not.toContainText(privateText); // whispers are not public history
  } finally { await first.close(); await second.close(); await third.close(); }
});
