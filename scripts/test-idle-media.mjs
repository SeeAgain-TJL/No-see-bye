import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), {chromium}=require(process.env.QA_PLAYWRIGHT_MODULE || 'playwright-core');
process.env.NODE_ENV='production';const app=require('next')({dev:false});await app.prepare();
const sample=await readFile('public/visuals/films/grassland-mobile-v1.webp');
const items=[0,1,2].map(i=>({id:`entry-${i}`,title:`test ${i}`,userId:'guest-test',user:{username:'tester'},visibility:'public',tags:[],happenedAt:'2026-12-18T10:00:00Z',assets:[{id:`img-${i}`,mime:'image/webp',filename:'photo.webp',width:768,height:432,url:`/fixture/photo-${i}`}]}));
const requests=[]; let hold=false,authGate=null;const handle=app.getRequestHandler();
const server=createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/api/auth/me'||u.pathname==='/api/memories'){if(u.pathname==='/api/auth/me'&&authGate)await authGate.promise;res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(u.pathname==='/api/auth/me'?{user:null}:{items,nextCursor:null}));return;}
 if(u.pathname.startsWith('/fixture/photo-')){const record={path:u.pathname,variant:u.searchParams.get('variant'),cancelled:false};requests.push(record);res.writeHead(200,{'Content-Type':'image/webp','Content-Length':sample.length,'Cache-Control':'private, no-store'});if(record.path.endsWith('1')&&record.variant==='display'&&hold){res.write(sample.subarray(0,256));res.on('close',()=>{record.cancelled=!res.writableEnded});return;}res.end(sample);return;}
 await handle(req,res);
});server.listen(0,'127.0.0.1');await once(server,'listening');const baseURL=`http://127.0.0.1:${server.address().port}`,browser=await chromium.launch();
try{
 const cold=await browser.newContext({javaScriptEnabled:false,baseURL});const blank=await cold.newPage();await blank.goto('/');assert.ok(await blank.locator('.cover-poster').isVisible());assert.ok(await blank.locator('.topbar').isVisible());await cold.close();
 for(const [width,mode] of [[390,'warm'],[1440,'interrupt'],[390,'save']]){
  requests.length=0;hold=mode==='interrupt';const ctx=await browser.newContext({baseURL,viewport:{width,height:850},hasTouch:width===390,reducedMotion:'reduce'});const page=await ctx.newPage();page.setDefaultTimeout(8000);
  if(mode==='save')await page.addInitScript(()=>Object.defineProperty(navigator,'connection',{value:Object.assign(new EventTarget(),{saveData:true})}));
  await page.goto('/');await page.locator('.contact-print button').first().click();const modal=page.locator('dialog[open]');await modal.locator('.immersive-image[data-state=ready]').waitFor();
  const hits=()=>requests.filter(r=>r.variant==='display'&&r.path.endsWith('1'));
  if(mode==='save'){await page.waitForTimeout(1700);assert.equal(hits().length,0);}else{
   for(let i=0;i<60&&!hits().length;i++)await page.waitForTimeout(100);assert.equal(hits().length,1);
   if(hold){await page.keyboard.press('Shift');for(let i=0;i<10&&!hits()[0].cancelled;i++)await page.waitForTimeout(50);assert.ok(hits()[0].cancelled,'input must abort a running speculative transfer');hold=false;}
   await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('/fixture/photo-1?variant=display')&&e.decodedBodySize>1000));
   const before=hits().length;await modal.getByRole('button',{name:'下一张'}).click();await modal.locator('.immersive-image[data-state=ready]').waitFor();assert.match(await modal.locator('.immersive-image img').getAttribute('src'),/^blob:/);assert.equal(hits().length,before,'opening a warmed photo must reuse the bytes');
  }
  await ctx.close();console.log('PASS',width,mode);
 }
 authGate=Promise.withResolvers();const page=await browser.newPage({baseURL});const requested=page.waitForRequest(r=>r.url().includes('/api/memories?scope=public'));await page.goto('/memories?scope=public',{waitUntil:'domcontentloaded'});await requested;await page.locator('.contact-print img').first().waitFor();authGate.resolve();console.log('PASS server-rendered home and public gallery with held session');
}catch(error){console.error(error);process.exitCode=1;}finally{authGate?.resolve();await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));await app.close();}
