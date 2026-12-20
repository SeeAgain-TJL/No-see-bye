// Split actual WebP payloads rather than delaying a completed response in Playwright.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA_PLAYWRIGHT_MODULE || 'playwright-core');
process.env.NODE_ENV = 'production';
const app = require('next')({dev:false}); await app.prepare();
const handler = app.getRequestHandler();
const releases = new Map();
const server = createServer(async (req,res) => {
  if (releases.has(req.url)) {
    const {promise,started} = releases.get(req.url);
    const bytes = await readFile(`public${req.url}`);
    res.writeHead(200, {'Content-Type':'image/webp','Cache-Control':'no-store','Content-Length':bytes.length});
    const cut = Math.floor(bytes.length/2); res.write(bytes.subarray(0,cut)); started.resolve();
    if (await promise) res.end(bytes.subarray(cut)); else res.destroy();
  } else await handler(req,res);
});
function split(path) { const gate=Promise.withResolvers(); gate.started=Promise.withResolvers(); releases.set(path,gate); return gate; }
server.listen(0,'127.0.0.1'); await once(server,'listening');
const browser = await chromium.launch();
try {
 for (const width of [390,1440]) {
  const mobile = width===390;
  const ctx = await browser.newContext({baseURL:`http://127.0.0.1:${server.address().port}`,viewport:{width,height:850},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  const cdp=await ctx.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:70,downloadThroughput:375000,uploadThroughput:375000});
  const media=[];page.on('request',r=>{if(/(?:\.mp4|-loop-v1\.(?:avif|webp))$/.test(r.url()))media.push(new URL(r.url()).pathname)});
  const poster=split(`/visuals/films/grassland-${mobile?'mobile':'cover'}-v1.webp`);
  await page.goto('/memories?scope=public',{waitUntil:'domcontentloaded'});
  const picture=page.locator('.cover-poster'); await picture.waitFor(); await poster.started.promise;
  await page.waitForTimeout(450);assert.ok((await picture.evaluate(e=>getComputedStyle(e).backgroundImage)).includes('data:image/webp'));assert.equal(await picture.locator('img').evaluate(e=>getComputedStyle(e).opacity),'0');
  poster.resolve(true);await picture.locator('img[data-decoded]').waitFor(); assert.equal(media.length,0);
  const full=split('/visuals/films/grassland-full.webp');await page.locator('.journal-cover-photo').click({position:{x:12,y:12}});await full.started.promise;
  const dialog=page.locator('dialog[open]'); await dialog.locator('.immersive-preview[data-state=ready]').waitFor();
  const high=dialog.locator('.immersive-image img');assert.equal(await high.evaluate(e=>getComputedStyle(e).visibility),'hidden');
  full.resolve(!mobile);await dialog.locator('.immersive-image[data-state='+(mobile?'error':'ready')+']').waitFor({state:'attached'});
  assert.equal(await dialog.locator('.immersive-preview img').evaluate(e=>getComputedStyle(e).visibility),'visible');
  await page.keyboard.press('Escape'); await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>document.querySelector('.journal-cover-film .living-photo-render')?.dataset.live);
  const v=page.locator('.journal-cover-film .living-photo-render');assert.equal(await v.evaluate(e=>e.videoWidth ?? e.naturalWidth),mobile?960:1920);
  assert.deepEqual([...new Set(media)],[mobile?'/visuals/films/grassland-loop-v1.avif':'/visuals/films/grassland-motion-1080-v2.mp4']);
  console.log(`PASS ${width}px: complete inline frame during split transfer, viewer preview retained on ${mobile?'failure':'HD reveal'}, actual motion ${await v.evaluate(e=>(e.videoWidth ?? e.naturalWidth)+'x'+(e.videoHeight ?? e.naturalHeight))}`);
  await ctx.close(); releases.clear();
 }
} catch(error) {console.error(error);process.exitCode=1;} finally {for(const g of releases.values())g.resolve(false);await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r)); await app.close();}
