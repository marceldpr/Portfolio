// Run against a production preview. Optional arguments: Playwright path, base URL.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
const { chromium, webkit } = createRequire(import.meta.url)(process.argv[2] || 'playwright');
const base = process.argv[3] || 'http://127.0.0.1:3351';
const mesh = 'assets/work-gallery/vertex_animation_textures1_mesh.fbx';
assert.deepEqual(gunzipSync(await readFile(`${mesh}.gz.bin`)), await readFile(mesh));
for (const [name, engine, viewport] of [
  ['desktop', chromium, { width: 1440, height: 1000 }],
  ['mobile', webkit, { width: 390, height: 844 }],
]) {
  const browser = await engine.launch(name === 'desktop' ? { channel: 'chrome' } : {});
  try {
    // A returning project's still must be the one that gates readiness too.
    for (const [selected, poster] of [[0, 'copilot'], [3, 'alana-design-system']]) {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      const requests = []; const errors = []; const pending = [];
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      page.on('request', request => requests.push(request.url()));
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(index => {
        history.replaceState({ portfolioProject: index }, '', location.href);
      }, selected);
      await page.route('**/work-gallery/posters/*.webp', async route => {
        if (!route.request().url().endsWith(`/${poster}.webp`)) {
          pending.push(route.request().url());
          await gate;
        }
        await route.continue();
      });
      try {
        await page.goto(`${base}/#work-section`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.querySelector('.selected-work')?.dataset.ready === 'true');
        assert(requests.some(url => url.endsWith('.fbx.gz.bin')));
        assert(!requests.some(url => url.endsWith('.fbx')));
        assert(!requests.some(url => /cover-hq\.avif|design-system-hero\.avif/.test(url)));
        assert.equal(new Set(pending).size, 4, 'All other posters remain pending while selected project is ready');
        assert.match(await page.locator('.work-caption-open').innerText(), selected === 0 ? /Copilot/ : /design system/);
        release();
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `/tmp/gallery-loading-${name}-${selected}.png` });
        assert.deepEqual(errors, []);
        console.log('PASS', name, selected, 'ready with all four other stills held; compressed mesh; no animated AVIF downloads');
      } finally { release(); await page.close(); }
    }
    if (name === 'desktop') {
      for (const failure of ['missing', 'unsupported']) {
        const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
        const requests = [];
        page.on('request', request => requests.push(request.url()));
        if (failure === 'missing') await page.route('**/*.fbx.gz.bin', route => route.fulfill({ status: 404, body: '' }));
        else await page.addInitScript(() => { window.DecompressionStream = undefined; });
        await page.goto(`${base}/#work-section`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.querySelector('.selected-work')?.dataset.ready === 'true');
        assert(requests.some(url => url.endsWith('.fbx')));
        console.log('PASS original mesh fallback', failure);
        await page.close();
      }
      const page = await browser.newPage({ viewport });
      const requests = [];
      page.on('request', request => requests.push(request.url()));
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelector('.selected-work')?.dataset.ready === 'true');
      assert.equal(await page.evaluate(() => scrollY), 0);
      assert(requests.some(url => url.endsWith('/posters/copilot.webp')));
      assert(!requests.some(url => /cover-hq\.mp4/.test(url)), 'Offscreen gallery video should not start during origami');
      console.log('PASS Works prepared during introduction, before scrolling, without gallery video download');
      await page.close();
    }
  } finally { await browser.close(); }
}
