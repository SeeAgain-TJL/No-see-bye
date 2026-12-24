// Mobile covers must paint real motion but never expose a tappable native player.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.QA_PLAYWRIGHT_MODULE || 'playwright-core');
process.env.NODE_ENV = 'production';
const app = require('next')({ dev: false });
await app.prepare();
const server = createServer(app.getRequestHandler()).listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      await page.route('**/api/auth/me', route => route.fulfill({json: {user: null}}));
      await page.route('**/api/memories?*', route => route.fulfill({json: {items: [], nextCursor: null}}));
      const requests = []; page.on('request', req => { if(/(?:\.mp4|-loop-v1\.(?:avif|webp))$/.test(req.url())) requests.push(req.url()); });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      const hero = page.locator('.cinematic-opening');
      const assertCompact = async () => {
        assert((await hero.boundingBox()).height <= 265, 'cover leaves room for photos');
        assert.equal(await hero.locator('.cinematic-opening-brand').isVisible(), false);
        assert.equal(await hero.locator('.cinematic-opening-actions').isVisible(), false);
        assert(await hero.getByRole('heading').isVisible());
        const collection = await page.locator('.projection-contact-heading').boundingBox();
        assert(collection.y + collection.height <= page.viewportSize().height, 'collection heading visible without scrolling');
      };
      await assertCompact();
      const art = page.locator('.cinematic-opening-art');
      await art.locator('img[data-decoded]').waitFor();
      assert.equal(await art.locator('video').count(), 0);
      assert.equal(requests.length, 0);
      await page.emulateMedia({reducedMotion:'no-preference'});
      const motion = art.locator('img.living-photo-render[data-live]'); await motion.waitFor({timeout:12000});
      const sample = () => art.screenshot();
      await page.waitForTimeout(450);
      const before = await sample();
      await page.locator('.opening-photo-surface').tap({position:{x:20,y:32}});
      await page.waitForTimeout(500);
      assert.notDeepEqual(await sample(), before, 'frames advance after a single tap');
      assert.equal(await page.locator('dialog[open]').count(), 0);
      assert(requests.length && requests.every(url => /-loop-v1\.(?:avif|webp)$/.test(url)));
      assert.equal(await motion.evaluate(c=>getComputedStyle(c).objectFit),'cover');
      const surface = page.locator('.opening-photo-surface');
      const bounds = await surface.boundingBox();
      const x = Math.round(bounds.x + 20), y = Math.round(bounds.y + 32);
      await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y);
      const dialog = page.locator('dialog.cover-photo-viewer[open]'); await dialog.waitFor();
      await dialog.locator('.immersive-image[data-state=ready]').waitFor();
      assert.equal(await dialog.locator('video').count(), 0);
      await dialog.locator('.immersive-stage').tap(); await dialog.waitFor({state:'hidden'});
      await motion.waitFor();
      await page.setViewportSize({width:844,height:390});
      await motion.waitFor(); await page.evaluate(() => scrollTo({top:0,behavior:'instant'})); await assertCompact(); assert.equal(await art.locator('video').count(),0);
      await page.emulateMedia({reducedMotion:'reduce'});
      await motion.waitFor({state:'detached'});
      await art.locator('img[data-decoded]').waitFor();
      console.log(`PASS ${engine.name()}: portrait, landscape, motion after tap, poster-only reduced motion`);
    } finally { await browser.close(); }
  }
} catch(error) { console.error(error.message); process.exitCode = 1; } finally { server.closeAllConnections(); await new Promise(r => server.close(r)); await app.close(); }
