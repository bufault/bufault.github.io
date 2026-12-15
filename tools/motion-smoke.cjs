const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({channel:'msedge'}),url=(process.env.BF_PREVIEW_URL||'http://127.0.0.1:62008').replace(/\/$/,'');try{
 const p=await b.newPage({viewport:{width:1207,height:974}}),errs=[];
 p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(()=>{window.addEventListener('pagereveal',e=>{
  if(!e.viewTransition)return;
  e.viewTransition.ready.then(()=>{let x=getComputedStyle(document.documentElement,'::view-transition-new(bf-pane)');window.crossInfo=[x.animationDuration,x.animationName,document.documentElement.dataset.bfSlide]}).catch(()=>{});
 });});
 await p.goto(url+'/');
 await Promise.all([p.waitForURL(url+'/archives/'),p.locator('.navbar-list a[href="/archives/"]').click()]);
 await p.waitForFunction(()=>Array.isArray(window.crossInfo));
 console.log('cross',await p.evaluate(()=>crossInfo));
 assert.deepEqual(await p.evaluate(()=>crossInfo),['0.54s','bf-slide-here','forward']);
 await Promise.all([p.waitForURL(url+'/categories/'),p.locator('.navbar-list a[href="/categories/"]').click()]);
 await p.goBack();
 assert.equal(new URL(p.url()).pathname,'/archives/');
 await p.waitForFunction(()=>window.crossInfo?.[2]==='back');
 assert.equal(await p.evaluate(()=>crossInfo[0]),'0.54s');
 await p.goto(url+'/docs/');
 await p.waitForSelector('#workspaceTabs button');
 let state=await p.evaluate(()=>{let a=document.querySelector('[data-read-mode=tabs]'),b=document.querySelector('[data-read-mode=flow]');a.click();let first=a.getAttribute('aria-pressed');b.click();let second=b.getAttribute('aria-pressed');return {first,second,animated:document.querySelector('.doc').getAnimations().map(a=>a.effect.getTiming().duration)};});
 assert.equal(state.first,'true');assert.equal(state.second,'true');assert(state.animated.includes(440));console.log('local',state);
 await p.locator('.bf-inner-open').click();
 const dlg=p.locator('#bf-inner-appearance');
 assert(await dlg.evaluate(x=>x.open));
 assert.match(await dlg.evaluate(x=>getComputedStyle(x).transitionDuration),/0\.36s/);
 await dlg.locator('button[type=submit]').click();
 assert(!(await dlg.evaluate(x=>x.open)));
 await p.locator('.top-actions .write-link').click();
 const f=p.frameLocator('#desk iframe');await f.locator('#editorMain').waitFor();
 const switchState=await f.locator('#modeSwitch').evaluate(e=>{e.click();let first=!document.querySelector('#arrangeMain').hidden;e.click();return [first,!document.querySelector('#editorMain').hidden,document.querySelector('#editorMain').getAnimations().some(a=>a.effect.getTiming().duration===440)];});
 assert.deepEqual(switchState,[true,true,true]);
 assert.deepEqual(errs,[]);
 const m=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await m.goto(url+'/docs/');await m.locator('#menuBtn').tap();await m.locator('#sidebar.open').waitFor();
 assert.match(await m.locator('#sidebar').evaluate(e=>getComputedStyle(e).transitionDuration),/0\.36s/);
 await m.locator('#sidebar .sidebar-head button').tap();
 await m.waitForFunction(()=>!document.querySelector('#sidebar').classList.contains('open'));
 await m.emulateMedia({reducedMotion:'reduce'});
 const reduced=await m.evaluate(()=>{document.querySelector('[data-read-mode=tabs]').click();return document.querySelector('.doc').getAnimations().length});
 assert.equal(reduced,0);console.log('PASS: history, immediate rapid toggles, settings, writing/arrange, mobile and reduced motion');

 const first=await b.newPage({viewport:{width:1207,height:974}});
 let unlockWall;
 const waitForWall=new Promise(r=>{unlockWall=r;});
 await first.route('**/appearance-defaults.json',async route=>{await waitForWall;await route.continue()});
 try{
   await first.goto(url+'/archives/',{waitUntil:'domcontentloaded'});
   const shell=await first.evaluate(()=>({
     canvas:getComputedStyle(document.documentElement).backgroundColor,
     body:getComputedStyle(document.body).backgroundColor,
     page:getComputedStyle(document.getElementById('swup')).backgroundColor,
     stage:document.documentElement.dataset.bfInnerScene
   }));
   assert.deepEqual(shell,{canvas:'rgb(19, 32, 48)',body:'rgba(0, 0, 0, 0)',page:'rgba(0, 0, 0, 0)',stage:'pending'});
 }finally{unlockWall();}
 await first.locator('html[data-bf-inner-scene=follow]').waitFor({state:'attached'});
 await first.evaluate(()=>localStorage.setItem('bf.scene.archives.mode','original'));
 await first.reload({waitUntil:'domcontentloaded'});
 assert.equal(await first.locator('html[data-bf-inner-scene]').count(),0);
 console.log('PASS: no light canvas before delayed wallpaper; original unchanged');
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})
