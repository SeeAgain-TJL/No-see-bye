// Exercises the real production bundle with isolated UI fixtures on loopback.
// QA_BASE instead runs read-only guest checks against an existing deployment.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.QA_PLAYWRIGHT_MODULE || 'playwright-core');
const external = Boolean(process.env.QA_BASE), output = process.env.QA_SCREENSHOTS;
const dimensions = [[540,720],[800,520],[512,512],[800,450],[480,720]];
const items = dimensions.map(([width,height],i) => ({id:`print-${i}`, userId:'tester', title:['山间小屋','草地','海洋','裂谷','冰川'][i], tags:[], location:'', content:'', visibility:'public', pinned:false, user:{username:'tester'}, happenedAt:'2026-11-18T10:00:00Z', assets:[{id:`img-${i}`,filename:`photo-${i}.jpg`,mime:'image/jpeg',url:`/journal-fixture-${i}.jpg`,width,height}]}));
let app,server,browser;
try {
  let baseURL = process.env.QA_BASE;
  if (!baseURL) {
    process.env.NODE_ENV='production'; app=require('next')({dev:false}); await app.prepare();
    server=createServer(app.getRequestHandler()); server.listen(0,'127.0.0.1'); await once(server,'listening');
    baseURL=`http://127.0.0.1:${server.address().port}`;
  }
  if (output) await mkdir(output,{recursive:true});
  browser=await chromium.launch();
  const samples=external ? [] : await Promise.all(dimensions.map(([w,h],i)=>require('sharp')(`public/visuals/auth-${['grassland','forest','ocean','rift','iceberg'][i]}.webp`).resize(w,h).jpeg().toBuffer()));
  for(const [width, columns] of [[1920,5],[1440,5],[1280,4],[768,2],[390,1],[320,1]]) {
    const ctx=await browser.newContext({baseURL,viewport:{width,height:width>=768?900:844}, reducedMotion:'reduce', hasTouch:width<760});
    const page=await ctx.newPage(); page.setDefaultTimeout(10000);
    if(!external){
      await page.route('**/api/auth/me',r=>r.fulfill({json:{user:{id:'tester',username:'tester',email:null}}}));
      await page.route(/\/api\/memories(?:\?|$)/,r=>r.fulfill({json:{items,nextCursor:null}}));
      await page.route(/\/api\/memories\/print-\d+(?:\/engagement)?(?:\?|$)/, async route => {
        const url = new URL(route.request().url());
        const item = items.find(entry => url.pathname.split('/')[3] === entry.id);
        if (url.pathname.endsWith('/engagement')) {
          if (route.request().method() === 'PUT') {
            const { kind, active } = route.request().postDataJSON();
            return route.fulfill({ json: { likes: kind === 'like' && active ? 1 : 0, comments: 0, liked: kind === 'like' && active, saved: kind === 'save' && active } });
          }
          return route.fulfill({ json: { items: [], nextCursor: null } });
        }
        return route.fulfill({ json: {...item, engagement:{likes:7,liked:false,comments:0,saved:false}} });
      });
      await page.route('**/journal-fixture-*.jpg*',r=>r.fulfill({body:samples[Number(r.request().url().match(/fixture-(\d+)\.jpg/)[1])], contentType:'image/jpeg'}));
    }
    try {
      for(const scope of ['mine','public']) {
        await page.goto(`/memories?scope=${scope}`);
        const header=page.locator('header.journal-masthead');
        await header.getByRole('heading',{name:scope==='mine'?'我的日常':'发现日常'}).waitFor();
        const image=header.locator('.journal-cover-film img'); await image.evaluate(img=>img.decode());
        const poster = await image.evaluate(img=>new URL(img.currentSrc).pathname);
        assert(poster.endsWith(width<=640?'-mobile-v1.webp':'-cover-v1.webp'), 'responsive cover poster: '+poster);
        const frame=await header.boundingBox(), film=await image.boundingBox();
        assert(frame.height>=200 && frame.height<=400 && (width < 1500 || frame.width>1300), JSON.stringify(frame));
        assert(Math.abs(film.x-frame.x)<1 && Math.abs(film.width-frame.width)<1 && Math.abs(film.height-frame.height)<1, 'the still must fill the whole cover');
        assert.equal(await header.locator('.journal-cover-echo').count(),0);
        assert.deepEqual(await image.evaluate(img => [getComputedStyle(img.parentElement).maskImage,getComputedStyle(img).filter,getComputedStyle(img).objectFit]),['none','none','cover']);
        for(const ctl of await header.locator('h1,.journal-masthead-actions > *, .journal-scope-switch').all()) {
          const b=await ctl.boundingBox(); assert(b.x>=frame.x && b.y>=frame.y && b.x+b.width<=frame.x+frame.width+1 && b.y+b.height<=frame.y+frame.height+1);
        }
        const video=header.locator('.living-photo-render'); assert.equal(await header.locator('.living-photo-render[src]').count(),0,'reduced motion should not fetch motion');
        if (width===1280 || width===390) {
          await page.emulateMedia({reducedMotion:'no-preference'});
          await page.waitForFunction(()=>{return !!document.querySelector('.journal-cover-film .living-photo-render[data-live]');});
          const moving=await video.boundingBox(); assert(Math.abs(moving.x-frame.x)<1 && Math.abs(moving.width-frame.width)<1);
          assert.equal(await video.evaluate(v=>getComputedStyle(v).objectFit),'cover');
          if(width===390) assert.equal(await header.locator('video').count(),0,'no mobile player surface');
          else { const t=await video.evaluate(v=>v.currentTime); await page.waitForFunction(t=>document.querySelector('.journal-cover-film video').currentTime>t+.25,t); }
          await page.emulateMedia({reducedMotion:'reduce'});
        }
        await header.locator('.journal-cover-photo').click({position:{x:12,y:12}});
        const viewer=page.locator('dialog.immersive-viewer[open]'); await viewer.waitFor();
        await viewer.locator('.immersive-stage').click(); await viewer.waitFor({state:'hidden'});
        if(external && scope==='mine') {await header.locator('a[href="/login"]').waitFor();continue;}
        const month=header.getByRole('button',{name:'按月浏览'}); await month.click(); assert.equal(await month.getAttribute('aria-expanded'),'true'); await month.click();
        if(!external && scope==='public' && width===390){
          await header.locator('.journal-main-action').tap();
          await page.waitForURL(url => url.pathname.startsWith('/memories/print-') && url.searchParams.get('scope') === 'public');
          await page.locator('.public-comments').waitFor();
          assert.equal(await page.locator('.detail-actions').count(),0);
        }
        for(const view of ['grid','timeline','gallery']) {
          await page.goto(`/memories?scope=${scope}&view=${view}`);
          const card=page.locator(view==='grid'?'.projection-contact-photo':'.journal-mounted-photo').first();
          await card.scrollIntoViewIfNeeded();
          const fg=card.locator(view==='grid'?'.contact-print img':'.journal-photo-face .print-open img'), bg=card.locator(view==='grid'?'.contact-backdrop img':'.journal-photo-matte img');
          await fg.evaluate(img=>img.decode()); await bg.evaluate(img=>img.decode());
          const album = page.locator(view==='grid'?'.projection-contact-card':view==='gallery'?'.journal-wall-grid .wall-item':'.memory-feed .memory-card').first();
          assert.equal(await album.locator('[data-finish], [data-relief]').count(),0);
          assert.deepEqual(await fg.evaluate(el=>[getComputedStyle(el).clipPath,getComputedStyle(el.parentElement,'::after').content]),['none','none']);
          if(output && view==='grid' && scope==='public' && [390,1440].includes(width)) await album.screenshot({path:path.join(output,'unframed-card-'+width+'.png')});
          assert.equal(await fg.evaluate(e=>e.currentSrc),await bg.evaluate(e=>e.currentSrc));
          assert.equal(await fg.evaluate(e=>getComputedStyle(e).objectFit),'contain');
          assert.equal(await fg.evaluate(e=>getComputedStyle(e).filter),'none');
          assert.match(await bg.evaluate(e=>getComputedStyle(e).filter+' '+getComputedStyle(e.parentElement).filter),/blur\(/);
          if(view==='grid' && !external) {
            const mount=await card.boundingBox(), print=await fg.boundingBox();
            const grid=page.locator('.memory-feed.grid');
            const cards=grid.locator('.projection-contact-card');
            const firstRow=await cards.evaluateAll(elements => {
              const rowTop = elements[0].getBoundingClientRect().top;
              return elements.filter(element => Math.abs(element.getBoundingClientRect().top - rowTop) < 1).length;
            });
            assert.equal(firstRow, columns, `${scope} at ${width}px: photos in the first row`);
            assert(Math.abs(mount.width / mount.height - .8)<.02, 'mount should scale proportionally');
            assert(Math.abs(print.width / print.height - .75)<.02, 'portrait must preserve the source ratio');
            assert.equal(await card.locator('.print-open svg, .projection-contact-expand').count(),0,'opening the photo needs no overlay arrow');
            if (scope==='mine') {
              assert.equal(await page.locator('.journal-entry-actions').count(),0);
              const trigger=page.getByRole('button',{name:'更多日常操作'}).first();
              const target=await trigger.boundingBox();
              assert(target.width>=44 && target.height>=44);
              if(width<760) await trigger.tap();
              else { await trigger.focus(); await page.keyboard.press('Enter'); }
              const menu=page.getByRole('dialog',{name:'日常操作'});
              await menu.getByRole('link',{name:'编辑'}).waitFor();
              await menu.getByRole('button',{name:'移到回收站'}).click();
              const confirm=page.getByRole('dialog',{name:'移到回收站？'});
              await confirm.getByRole('button',{name:'再想想'}).click();
              await confirm.waitFor({state:'hidden'});
            } else {
              assert.equal(await page.getByRole('button',{name:'更多日常操作'}).count(),0);
              assert.equal(await card.locator('.card-like').count(),0,'the like button does not belong to the photograph');
              assert.equal(await grid.getByRole('link',{name:/评论|收藏/}).count(),0);
              assert.equal(await grid.getByRole('button',{name:/评论|收藏/}).count(),0);
            }
          }
          if(view!=='grid') {
            const box=await card.boundingBox(),inner=await fg.boundingBox();
            assert(box.height>=115 && inner.width<box.width-6 && inner.height<box.height-6, JSON.stringify({width,view,box,inner}));
            if(view==='timeline' && !external) assert(box.width/box.height<1.3,'portrait must not sit in a horizontal strip');
          }
          if (!external && scope==='public') {
            for(const entry of await page.locator(view==='grid'?'.projection-contact-card':view==='gallery'?'.journal-wall-grid .wall-item':'.memory-feed .memory-card').all()) {
              const b=await entry.locator(':scope > .card-like button').boundingBox(), p=await entry.boundingBox();
              const right=p.x+p.width-b.x-b.width, bottom=p.y+p.height-b.y-b.height;
              assert(b.width>=43.5 && b.height>=43.5 && right>=3 && right<=6 && bottom>=3 && bottom<=6, JSON.stringify({view,width,b,p}));
            }
            const like=album.locator(':scope > .card-like button');
            assert.equal(await like.getAttribute('aria-label'),'点赞'); assert.equal(await like.textContent(),'');
            if(width<760) await like.tap(); else await like.click();
            await album.getByRole('button',{name:'取消点赞',exact:true}).waitFor();
            assert.equal(await like.getAttribute('aria-pressed'),'true'); assert.equal(await like.textContent(),'');
            if(width<760) await like.tap(); else await like.click();
            await album.getByRole('button',{name:'点赞',exact:true}).waitFor();
            assert.equal(await like.getAttribute('aria-pressed'),'false');
            assert.equal(await viewer.count(),0);
          }
          if(width<760) await fg.tap(); else await fg.click(); await viewer.waitFor(); assert.equal(await viewer.locator('[data-finish]').count(),0); await viewer.locator('.immersive-stage').click(); await viewer.waitFor({state:'hidden'});
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          if(!external && [1440,390].includes(width)) {
            const path='/memories/print-0'+(scope==='public'?'?scope=public':'');
            const url=page.url();
            const enter=async () => {
              await page.waitForURL(new URL(path,baseURL).href);
              if(scope==='public') {
                const actions=page.getByRole('group',{name:'公开日常互动'});
                assert.equal(await actions.getByRole('button',{name:'点赞，7 个赞'}).textContent(),'7');
                assert.equal(await actions.getByRole('link',{name:'评论',exact:true}).getAttribute('href'),'#comments');
                await actions.getByRole('button',{name:'收藏',exact:true}).click();
                await actions.getByRole('button',{name:'取消收藏'}).waitFor();
                await page.getByRole('textbox',{name:'写评论'}).waitFor();
              }
              await page.goto(url);
            };
            await card.scrollIntoViewIfNeeded();
            if(width<760) await card.tap({position:{x:4,y:20}}); else await card.click({position:{x:4,y:20}});
            await enter();
            const caption=page.locator(view==='grid'?'.projection-contact-caption h3':view==='gallery'?'.wall-caption strong':'.memory-title h2').first();
            if(width<760) await caption.tap(); else await caption.click();
            await enter();
          }
          if(output && view==='grid' && [320,390,1440,1920].includes(width)){
            await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
            if(scope==='public' && width===1440 && !external){
              const row=page.locator('.memory-feed.grid'); await row.scrollIntoViewIfNeeded();
              await page.waitForFunction(()=>document.querySelectorAll('.memory-feed.grid .contact-print [data-state=ready]').length===5);
              await row.screenshot({path:path.join(output,'public-card-row.png'),animations:'disabled'});
              await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
            }
            await page.screenshot({path:path.join(output,`${scope}-${width}.png`),fullPage:true});
          }
        }
      }
      if (!external && [1920,390].includes(width)) {
        await page.route('**/api/account', r=>r.fulfill({json:{user:{username:'tester',hasLocalPassword:true},usedBytes:64,records:1,quotaBytes:null,security:{requiresEmailVerification:false,recoveryEmails:[]}}}));
        await page.goto('/settings');
        const password=page.getByLabel('新密码',{exact:true}), confirm=page.getByLabel('确认新密码');
        await confirm.waitFor();
        const a=await password.boundingBox(), b=await confirm.boundingBox();
        assert(b.y>=a.y+a.height && Math.abs(a.x-b.x)<1 && Math.abs(a.width-b.width)<1);
        assert(!/图片不超过 5 MB|不设个人总量上限/.test(await page.locator('.settings-grid').innerText()));
        await page.getByRole('button',{name:'更换头像'}).waitFor();
        await page.goto('/');
        const play=page.getByRole('button',{name:'自动播放照片，每张停留2秒'});
        await play.waitFor();
        await page.waitForFunction(() => [...document.querySelectorAll('.gallery-photo[data-current=true] img')].some(img => img.complete && img.naturalWidth > 0));
        assert.equal(await page.locator('.gallery-playback-progress').count(),0);
        const grid=await page.locator('.projection-contact-grid').boundingBox(), sheet=await page.locator('.projection-contact-sheet').boundingBox();
        assert(grid.width/sheet.width<=.93,'home photo mounts should leave breathing room');
        const tracks=await page.locator('.projection-contact-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
        assert.equal(tracks,width===1920?4:2,'home retains its own gallery density');
        if (width===1920) {
          await page.emulateMedia({reducedMotion:'no-preference'});
          const next=page.getByRole('button',{name:'第2张照片',exact:true});
          await play.click(); await page.mouse.move(0,0);
          const start=performance.now();
          await page.waitForFunction(()=>document.querySelector('.gallery-contacts button:nth-child(2)')?.getAttribute('aria-pressed')==='true',{},{timeout:2900});
          assert(performance.now()-start>=1750);
          assert.equal(await next.getAttribute('aria-pressed'),'true');
        }
      }
      console.log(`PASS ${width}px: panoramic covers, in-frame actions, photo viewer, mounted grid/timeline/wall photos`);
    } finally {await ctx.close();}
  }
} catch(e){console.error(e);process.exitCode=1;} finally {await browser?.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await app?.close();}
