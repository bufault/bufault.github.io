(async () => {
 const clock=await import('/wallpaper-resume.js').catch(()=>null);
  const root=document.documentElement,body=document.body;
  if(!body||document.querySelector('.bf-narrow-masthead')||document.getElementById('bf-inner-appearance'))return;
  const scope=body.classList.contains('bf-writer')?'write':
    body.matches('.docs-page,.docs-guide-page')?'docs':
    location.pathname.match(/^\/(archives|categories|tags|about)(?:\/|$)/)?.[1]||'article';
  const pref='bf.scene.'+scope+'.', defaults='/images/docs-hero.webp';
  const get=(name,fallback)=>{try{return localStorage.getItem(name)??fallback}catch{return fallback}};
  const set=(name,value)=>{try{localStorage.setItem(name,value);return true}catch{return false}};
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const allowedMode=['original','follow','custom','vscode'];
  const allowedGlass=['clear','mist','quiet'];
  const format={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif',mp4:'video/mp4',webm:'video/webm'};
  let mode=get(pref+'mode','follow'),glass=get(pref+'glass','mist'),stopped=get(pref+'pause','0')==='1',seq=0,media,scene,objectURLs=[],db;
  if(!allowedMode.includes(mode))mode='follow';
  if(!allowedGlass.includes(glass))glass='mist';

  function access(action,key,value){
    if(!db)db=new Promise((resolve,reject)=>{
      const req=indexedDB.open('bufault-appearance',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('settings');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(Error('浏览器存储暂不可用'));
    }).catch(e=>{db=null;throw e});
    return db.then(d=>new Promise((resolve,reject)=>{
      const t=d.transaction('settings',action==='get'?'readonly':'readwrite');
      const r=t.objectStore('settings')[action](...(action==='put'?[value,key]:[key]));
      r.onerror=()=>reject(r.error||Error('保存失败'));
      t.oncomplete=()=>resolve(r.result);t.onabort=t.onerror=()=>reject(t.error||Error('保存失败'));
    }));
  }
  function relative(raw){
    if(typeof raw!=='string'||!raw.startsWith('/')||raw.startsWith('//'))return '';
    const url=new URL(raw,location.href);
    return url.origin===location.origin?url.pathname+url.search:'';
  }
  function release(){
    if(media){clock?.save(media);media.pause();media.removeAttribute('src');media.load();}
    scene?.remove();media=scene=null;
    objectURLs.forEach(url=>URL.revokeObjectURL(url));objectURLs=[];
    delete root.dataset.bfInnerScene;delete root.dataset.bfVscode;
  }
  const blobURL=blob=>{const url=URL.createObjectURL(blob);objectURLs.push(url);return url};
  function play(){
    if(!media)return;
    if(document.hidden||stopped||reduce.matches||navigator.connection?.saveData){media.pause();return;}
    if(!media.hasAttribute('src'))media.src=media.dataset.src;
    if(media.paused)media.play().catch(()=>{});
  }
  function setScene(source){
    const signature=source.key||(source.clip instanceof Blob||source.poster instanceof Blob?'':(relative(source.image)||defaults)+'|'+relative(source.video));
    if(signature&&scene?.dataset.source===signature){play();return;}
    release();
    scene=document.createElement('div');scene.className='bf-inner-wall';scene.dataset.source=signature;scene.setAttribute('aria-hidden','true');
    const picture=new Image();picture.alt='';picture.src=source.poster instanceof Blob?blobURL(source.poster):relative(source.image)||defaults;
    picture.addEventListener('error',()=>{if(!picture.src.endsWith(defaults))picture.src=defaults},{once:true});
    scene.append(picture);
    if(source.video||source.clip instanceof Blob){
      media=document.createElement('video');media.muted=true;media.loop=true;media.playsInline=true;media.preload='none';media.tabIndex=-1;
      media.dataset.src=source.clip instanceof Blob?blobURL(source.clip):relative(source.video);
      const video=media;clock?.track(video,source.key||media.dataset.src);
      video.addEventListener('playing',()=>video.dataset.playing='true');
      scene.append(video);
    }
    body.prepend(scene);root.dataset.bfInnerScene=mode;root.dataset.bfInnerGlass=glass;play();
  }
  function fromRecord(record){
    const featured=clock?.featured(record);
    if(featured)return {video:featured.video,image:featured.poster};
    return record?.blob instanceof Blob ? record.blob.type.startsWith('video/')
      ? {clip:record.blob,poster:record.poster,key:clock?.blobKey(record)}: {poster:record.blob}:null;
  }
  async function choose(){
    const id=++seq;
    let parentDark=false;
    if(scope==='write'&&mode==='follow'&&window.parent!==window){try{parentDark=!!parent.document.documentElement.dataset.bfVscode;}catch{}}
    if(mode==='vscode'||mode==='follow'&&(get('bf.appearance.mode','wallpaper')==='vscode'||parentDark)){release();root.dataset.bfVscode='1';return;}
    if(mode==='original'){release();return;}
    let source=null;
    if(mode==='custom')source=fromRecord(await access('get','wallpaper:'+scope).catch(()=>null));
    if(mode==='follow'){
      if(scope==='write'&&!stopped&&window.parent!==window){
        try{
          if(parent.document.documentElement.dataset.bfInnerScene==='follow'){
            if(id!==seq)return;
            release();root.dataset.bfInnerScene='parent';root.dataset.bfInnerGlass=glass;return;
          }
        }catch{}
      }
      source=fromRecord(await access('get','wallpaper').catch(()=>null));
      if(!source){
        source=await fetch('/appearance-defaults.json',{credentials:'same-origin',cache:'no-store'})
         .then(r=>r.ok?r.json():null).catch(()=>null);
      }
    }
    if(id!==seq)return;
    if(!source&&mode==='custom'){release();return;}
    setScene(source||{image:defaults});
  }
  async function mediaPoster(blob){
    const isVideo=blob.type.startsWith('video/'),el=document.createElement(isVideo?'video':'img'),url=URL.createObjectURL(blob);
    try{
      await new Promise((resolve,reject)=>{
        let timer;const done=ok=>{clearTimeout(timer);ok?resolve():reject(Error('浏览器无法读取该素材。'));};
        timer=setTimeout(()=>done(false),10000);
        el.onerror=()=>done(false);
        if(isVideo){el.muted=true;el.playsInline=true;el.preload='auto';el.onloadeddata=()=>done(el.videoWidth>0);}
        else el.onload=()=>done(el.naturalWidth>0);
        el.src=url;
      });
      if(!isVideo)return null;
      const c=document.createElement('canvas');c.width=Math.min(el.videoWidth,900);c.height=Math.max(1,Math.round(c.width*el.videoHeight/el.videoWidth));
      try{c.getContext('2d').drawImage(el,0,0,c.width,c.height);return await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.8));}catch{return null;}
    }finally{if(isVideo){el.pause();el.removeAttribute('src');el.load();}URL.revokeObjectURL(url);}
  }

  const opener=document.createElement('button');
  opener.type='button';opener.className='bf-inner-open bf-background-toggle';opener.title='背景设置';opener.setAttribute('aria-haspopup','dialog');opener.setAttribute('aria-label','本页背景设置');
  opener.innerHTML='<span class="bf-background-label">背景</span>';
  const host=document.querySelector(':is(.docs-page,.docs-guide-page) .top-actions,#swup .navbar-container .right,.bf-writer>header');
  const anchor=host?.querySelector('#themeToggle,#auth,.menu');
  if(anchor?.parentElement===host)anchor.before(opener);else if(host)host.prepend(opener);else body.append(opener);
  const dialog=document.createElement('dialog');dialog.id='bf-inner-appearance';dialog.setAttribute('aria-labelledby','bf-inner-title');
  dialog.innerHTML='<header class="bf-inner-settings-head"><h2 id="bf-inner-title">本页背景</h2><form method="dialog"><button type="submit">关闭</button></form></header>'+
    '<p>设置只保存在这个浏览器。不同栏目可以用不同背景。</p>'+
    '<fieldset><legend>背景模式</legend><label><input type="radio" name="inner-mode" value="follow">跟随首页</label><label><input type="radio" name="inner-mode" value="original">原版</label><label><input type="radio" name="inner-mode" value="vscode">深灰 · VS Code</label><label><input type="radio" name="inner-mode" value="custom">自定义</label></fieldset>'+
    '<button type="button" id="bf-vscode-default">设为全站深灰默认</button><p class="bf-vscode-help">仅更改本浏览器的背景模式，保留所有壁纸。</p>'+
    '<fieldset><legend>透底</legend><label><input type="radio" name="inner-glass" value="clear">清透</label><label><input type="radio" name="inner-glass" value="mist">柔雾</label><label><input type="radio" name="inner-glass" value="quiet">沉静</label></fieldset>'+
    '<label for="bf-inner-file">选图片或视频</label><input id="bf-inner-file" type="file" accept=".jpg,.jpeg,.png,.webp,.avif,.mp4,.webm">'+
    '<label class="bf-inner-pause"><input type="checkbox" id="bf-inner-pause">暂停动态背景</label><p role="status" id="bf-inner-status"></p>';
  body.append(dialog);
  window.bfBrightness?.mount(dialog);
  const status=dialog.querySelector('#bf-inner-status'),file=dialog.querySelector('#bf-inner-file'),pause=dialog.querySelector('#bf-inner-pause');
  const inputs=name=>[...dialog.querySelectorAll('input[name="'+name+'"]')];
  const sync=()=>{inputs('inner-mode').forEach(r=>r.checked=r.value===mode);inputs('inner-glass').forEach(r=>r.checked=r.value===glass);pause.checked=stopped;};
  const report=s=>status.textContent=s;
  opener.addEventListener('click',()=>{sync();report('');dialog.showModal();});
  dialog.querySelector('#bf-vscode-default').addEventListener('click',async()=>{
    let saved=set('bf.appearance.mode','vscode');
    for(const area of ['docs','write','archives','categories','tags','about','article'])saved=set('bf.scene.'+area+'.mode','follow')&&saved;
    mode='follow';sync();await choose();report(saved?'全站默认已设为深灰。原壁纸保留，可随时切回。':'浏览器未允许保存，暂时只预览。');
  });
  dialog.addEventListener('change',async e=>{
    const input=e.target;
    if(input.name==='inner-mode'&&allowedMode.includes(input.value)){
      const next=input.value;
      if(next==='custom'&&!await access('get','wallpaper:'+scope).catch(()=>null)){
        if(mode!==next){sync();report('先选择图片或视频，原背景会保留到更换成功。');}return;
      }
      mode=next;const saved=set(pref+'mode',mode);sync();await choose();
      report(saved?'已保存。':'当前浏览器未允许保存，暂时仅预览。');
    }
    if(input.name==='inner-glass'&&allowedGlass.includes(input.value)){glass=input.value;root.dataset.bfInnerGlass=glass;set(pref+'glass',glass);}
    if(input===pause){stopped=pause.checked;set(pref+'pause',stopped?'1':'0');if(mode==='follow'&&scope==='write'&&window.parent!==window)choose();else play();}
  });
  file.addEventListener('change',async ()=>{
    const item=file.files?.[0];file.value='';if(!item)return;
    const type=format[item.name.split('.').at(-1)?.toLowerCase()];
    if(!type||!item.size){report('请选择支持的图片或视频格式。');return;}
    file.disabled=true;report('正在读取背景…');
    try{
      const blob=item.slice(0,item.size,type),poster=await mediaPoster(blob);
      await access('put','wallpaper:'+scope,{blob,poster,name:item.name});
      mode='custom';set(pref+'mode',mode);sync();await choose();report('已保存：'+item.name);
    }catch(e){report('没有更换背景。'+(e.name==='QuotaExceededError'?'浏览器留给本站的存储空间不足，请换较小的文件。':e.message||'浏览器不能存储此文件。'));}
    finally{file.disabled=false;}
  });
  document.addEventListener('visibilitychange',play);document.addEventListener('resume',play);
  window.addEventListener('storage',e=>{
    if(e.key===pref+'mode'){const next=get(pref+'mode','follow');mode=allowedMode.includes(next)?next:'follow';sync();choose();}
    else if(e.key==='bf.appearance.mode'&&mode==='follow')choose();
  });
  window.addEventListener('focus',play);window.addEventListener('pageshow',e=>{if(e.persisted&&mode==='follow')choose();else play();});reduce.addEventListener('change',play);
  window.addEventListener('pagehide',()=>{clock?.save(media);media?.pause();});
  if(scope==='write'&&window.parent!==window){
    try{
      const watch=new MutationObserver(()=>{if(mode==='follow')choose();});
      watch.observe(parent.document.documentElement,{attributes:true,attributeFilter:['data-bf-inner-scene','data-bf-vscode']});
      window.addEventListener('pagehide',()=>watch.disconnect(),{once:true});
    }catch{}
  }
  choose();
})();
