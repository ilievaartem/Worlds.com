/** Render every imported world's default room in Chromium; retain visual evidence. */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const baseURL = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const directory = 'artifacts/world-audit';
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 420 }, deviceScaleFactor: 1 });
const errors = [], failures = [], results = [], assets = [];
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => { if (r.url().includes('/imported/') && r.status() >= 400) assets.push({ url: r.url(), status: r.status() }); });
await page.route('**/__world_audit', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head><title>Worlds archive audit</title></head><body style="margin:0;background:#080b10"><div id="view" style="width:640px;height:420px"></div></body></html>' }));
try {
  await page.goto(baseURL + '/__world_audit');
  const worlds = await page.evaluate(async () => {
    const { WorldViewer } = await import('/src/WorldViewer.ts');
    const data = await (await fetch('/imported/world.json')).json();
    const state = window.__worldAudit = { data, stats: {}, messages: [] };
    state.viewer = new WorldViewer(document.getElementById('view'), data, {
      stats: value => { state.stats = value; }, portal() {}, status: value => state.messages.push(value),
    });
    state.viewer.setAnimations(false);
    return data.worlds.map(w => ({ id: w.id, name: w.name, room: data.rooms.find(r => r.worldId === w.id && r.name === w.defaultRoom)?.id, defaultRoom: w.defaultRoom }));
  });
  for (let i = 0; i < worlds.length; i++) {
    const world = worlds[i], start = Date.now();
    try {
      const state = await page.evaluate(async room => {
        const state = window.__worldAudit;
        await state.viewer.visitRoom(room);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        // Portal neighbours also load asynchronously. Wait for their bounded
        // preload waves, so the screenshot captures the resolved portal view.
        for (let pass = 0; pass < 3; pass++) {
          await Promise.allSettled([...state.viewer.repository.pending.values()]);
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }
        return { roomId: state.viewer.currentRoomId, stats: state.stats };
      }, world.room);
      if (state.roomId !== world.room) throw new Error('Room did not open');
      await page.waitForFunction(() => document.getElementById('view').dataset.assetsReady === 'true', null, { timeout: 15_000 });
      const image = `${String(i + 1).padStart(3, '0')}.jpg`;
      await page.screenshot({ path: `${directory}/${image}`, type: 'jpeg', quality: 65, timeout: 15_000 });
      const render = await page.evaluate(() => {
        const viewer = window.__worldAudit.viewer;
        return { calls: viewer.renderer.info.render.calls, triangles: viewer.renderer.info.render.triangles };
      });
      results.push({ ...world, image, render, ms: Date.now() - start });
      if ((i + 1) % 25 === 0) {
        await writeFile(`${directory}/progress.json`, JSON.stringify({ total: worlds.length, checked: i + 1, failures, errors }));
        console.log(`Rendered ${i + 1}/${worlds.length}; failures ${failures.length}`);
      }
    } catch (error) {
      failures.push({ ...world, error: String(error.message ?? error) });
    }
  }
} finally {
  await browser.close();
  await writeFile(`${directory}/results.json`, JSON.stringify({ checked: results.length, failures, errors, assets, results }, null, 2));
}
console.log(JSON.stringify({ checked: results.length, failures, errors, assets }));
if (failures.length || errors.length || assets.length) process.exitCode = 1;
