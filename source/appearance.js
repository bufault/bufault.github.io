(async () => {
 const clock=await import('/wallpaper-resume.js').catch(()=>null);
  const prefs={glass:['clear','mist','quiet'],mode:['wallpaper','vscode']};
  const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif',mp4:'video/mp4',webm:'video/webm'};
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const saveData=()=>navigator.connection?.saveData;
  const root=document.documentElement;
  let db, dispose;
  function connect(){
    if(db)return db;
    db=new Promise((resolve,reject)=>{
      const r=indexedDB.open('bufault-appearance',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('settings');
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
      r.onblocked=()=>reject(new Error('背景存储暂不可用'));
    }).catch(error=>{db=null;throw error;});
    return db;
  }
  async function store(action,value){
    const d=await connect();
    return new Promise((resolve,reject)=>{
      const tx=d.transaction('settings',action==='get'?'readonly':'readwrite');
      const r=tx.objectStore('settings')[action](...(action==='put'?[value,'wallpaper']:['wallpaper']));
      r.onerror=()=>reject(r.error||new Error('存储失败'));
      tx.oncomplete=()=>resolve(r.result);
      tx.onabort=tx.onerror=()=>reject(tx.error||new Error('存储失败'));
    });
  }
  async function inspect(file,type){
    const url=URL.createObjectURL(file), video=type.startsWith('video/');
    const el=document.createElement(video?'video':'img');
    try{
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>finish(false),9000);
        const finish=ok=>{clearTimeout(timer);ok?resolve():reject(new Error('这份素材无法读取，请换一份图片或视频。'));};
        el.onerror=()=>finish(false);
        if(video){
          el.muted=true;el.preload='auto';el.playsInline=true;
          el.onloadeddata=()=>finish(el.videoWidth>0);
        }else el.onload=()=>finish(el.naturalWidth>0);
        el.src=url;
      });
      if(!video)return null;
      const c=document.createElement('canvas');c.width=Math.min(800,el.videoWidth);c.height=Math.max(1,Math.round(c.width*el.videoHeight/el.videoWidth));
      try{c.getContext('2d').drawImage(el,0,0,c.width,c.height);return await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.79));}catch{return null;}
    }finally{
      if(video){el.pause();el.removeAttribute('src');el.load();}
      URL.revokeObjectURL(url);
    }
  }
  function setup(){
    const main=document.getElementById('swup');
    const dialog=document.getElementById('bf-appearance');
    if(!main||!dialog){dispose?.();dispose=undefined;return;}
    if(dialog.dataset.wired)return;
    dispose?.();dialog.dataset.wired='true';
    window.bfBrightness?.mount(dialog);
    const open=document.getElementById('bf-appearance-open'), file=document.getElementById('bf-wallpaper-file'), reset=document.getElementById('bf-wallpaper-reset');
    const pause=document.getElementById('bf-pause-motion'), status=document.getElementById('bf-appearance-status');
    try { pause.checked=localStorage.getItem('bf.appearance.pause')==='1'; } catch {}
    const initial=main.querySelector('[data-site-wallpaper]')||main.querySelector('.bf-wallpaper:not(.bf-user-wallpaper)');
    const inherited=initial?.querySelector('video[data-src]');
    if(inherited)clock?.track(inherited,inherited.dataset.src);
    let custom, urls=[], record, busy=false, generation=0, retry=[];
    let appearanceMode='wallpaper';try{if(localStorage.getItem('bf.appearance.mode')==='vscode')appearanceMode='vscode'}catch{}
    const lifecycle=new AbortController();
    const report=(message,error=false)=>{status.textContent=message;status.toggleAttribute('data-error',error);};
    const setBusy=value=>{busy=value;file.disabled=value;reset.disabled=value||!record;};
    function applyAppearanceMode(next,save=true){
      appearanceMode=next==='vscode'?'vscode':'wallpaper';
      if(appearanceMode==='vscode')root.dataset.bfVscode='1';else delete root.dataset.bfVscode;
      if(save)try{localStorage.setItem('bf.appearance.mode',appearanceMode);}catch{}
      playback();
      for(const input of dialog.querySelectorAll('input[name="bf-mode"]'))input.checked=input.value===appearanceMode;
    }
    function play(video){
      if(!video)return;
      if (appearanceMode==='vscode'||pause.checked||reduce.matches||saveData()||document.hidden||video.closest('[hidden]')){video.pause();return;}
      if(!video.hasAttribute('src'))video.src=video.dataset.src;
      if(video.paused)video.play().catch(()=>{});
    }
    function playback(){
      if(custom)inherited?.pause();else play(inherited);
      play(custom?.querySelector('video'));
    }
    function cancelResume(){retry.forEach(clearTimeout);retry=[];}
    function resumeScene(){
      cancelResume();
      playback();
      if(document.hidden||pause.checked||reduce.matches||saveData())return;
      // The browser sometimes releases the decoder just after restoring the tab.
      retry=[setTimeout(playback,150),setTimeout(playback,650)];
    }
    const listen={signal:lifecycle.signal};
    document.addEventListener('visibilitychange',resumeScene,listen);
    document.addEventListener('resume',resumeScene,listen);
    window.addEventListener('pageshow',resumeScene,listen);
    window.addEventListener('focus',resumeScene,listen);
    window.addEventListener('pagehide',()=>{
      cancelResume();clock?.save(inherited);clock?.save(custom?.querySelector('video'));inherited?.pause();custom?.querySelector('video')?.pause();
    },listen);
    function clearMedia(){
      if(custom){
        const v=custom.querySelector('video');
        if(v){clock?.save(v);v.pause();v.removeAttribute('src');v.load();}
        custom.remove();custom=null;
      }
      urls.forEach(url=>URL.revokeObjectURL(url));urls=[];
      if(initial)initial.hidden=false;
    }
    const src=blob=>{const url=URL.createObjectURL(blob);urls.push(url);return url;};
    function show(value){
      clearMedia();record=value;
      const featured=clock?.featured(value);
      if(featured||value?.blob instanceof Blob){
        if(initial)initial.hidden=true;
        inherited?.pause();
        custom=document.createElement('div');custom.className='bf-wallpaper bf-user-wallpaper';
        custom.setAttribute('aria-hidden','true');
        const video=Boolean(featured)||value.blob.type.startsWith('video/');
        const poster=video?value.poster:value.blob;
        const img=new Image();
        img.alt='';img.src=featured?.poster||(poster instanceof Blob?src(poster):'/images/docs-hero.webp');
        custom.append(img);
        if(video){
          const el=document.createElement('video');
          el.muted=true;el.loop=true;el.playsInline=true;el.preload='none';el.tabIndex=-1;el.dataset.src=featured?.video||src(value.blob);
          clock?.track(el,featured?.video||clock.blobKey(value));
          el.addEventListener('playing',()=>el.dataset.playing='true');
          custom.append(el);
        }
        main.prepend(custom);
      }
      reset.disabled=busy||!record;
      playback();
    }
    inherited?.addEventListener('playing',()=>inherited.dataset.playing='true');
    const toolbar=main.querySelector('.navbar-container .right');
    if(toolbar){const originalHost=open.parentElement;toolbar.prepend(open);if(originalHost?.classList.contains('bf-appearance-controls')&&!originalHost.childElementCount)originalHost.hidden=true;}
    open.hidden=false;
    open.addEventListener('click',()=>{
      for(const input of dialog.querySelectorAll('input[type=radio]')){
        const selected=input.name==='bf-mode'?appearanceMode:root.dataset.bfGlass||'mist';
        input.checked=input.value===selected;
      }
      report(record?'当前使用：'+record.name:'当前使用：默认背景');
      dialog.showModal();
    });
    dialog.addEventListener('change',e=>{
      const el=e.target;
      if(!(el instanceof HTMLInputElement)||el.type!=='radio'||!el.checked)return;
      const name=el.name.slice(3);
      if(!prefs[name]?.includes(el.value))return;
      if(name==='mode'){applyAppearanceMode(el.value);report('已保存默认背景。');return;}
      const data='bfGlass';
      root.dataset[data]=el.value;
      try{localStorage.setItem('bf.appearance.'+name,el.value);report('已保存。');}
      catch{report('已预览，但浏览器不允许保存此设置。',true);}
      for(const frame of document.querySelectorAll('iframe')){
        try{frame.contentDocument.documentElement.dataset[data]=el.value;}catch{}
      }
    });
    async function saveFile(selected){
      if(!selected||busy)return;
      const type=types[selected.name.split('.').pop()?.toLowerCase()];
      if(!type||selected.size===0){report('请选择支持的图片或视频格式。',true);return;}
      ++generation;setBusy(true);report('正在读取素材…');
      try{
        const blob=selected.slice(0,selected.size,type);
        const poster=await inspect(blob,type);
        const value={name:selected.name,blob,poster};
        await store('put',value);
        if(dialog.isConnected){applyAppearanceMode('wallpaper');show(value);report('已保存：'+value.name);}
      }catch(e){if(dialog.isConnected)report('没有更换背景。'+(e.name==='QuotaExceededError'?'浏览器留给本站的存储空间不足，请换较小的文件。':e.message||'请检查文件格式和浏览器存储空间。'),true);}
      finally{setBusy(false);}
    }
    file.addEventListener('change',()=>{const selected=file.files?.[0];file.value='';void saveFile(selected);},listen);

    const folder=dialog.querySelector('#bf-wallpaper-folder');
    const groups=dialog.querySelector('#bf-library-groups');
    const galleryStatus=dialog.querySelector('#bf-library-status');
    const preview=dialog.querySelector('#bf-library-preview');
    const previewImage=preview.querySelector('img'),previewVideo=preview.querySelector('video');
    const previewName=dialog.querySelector('#bf-library-name'),apply=dialog.querySelector('#bf-library-apply');
    let choice=null,previewURL='',selectedButton=null;
    const hidePreview=()=>{
      previewVideo.pause();
      previewVideo.removeAttribute('src');previewVideo.load();
      previewImage.removeAttribute('src');
      previewVideo.hidden=previewImage.hidden=preview.hidden=true;
      if(previewURL)URL.revokeObjectURL(previewURL);
      previewURL='';
      selectedButton?.setAttribute('aria-pressed','false');
      selectedButton=null;choice=null;
    };
    folder.addEventListener('change',()=>{
      const files=[...folder.files];folder.value='';
      if(!files.length)return;
      hidePreview();groups.replaceChildren();
      const albums=new Map();
      let count=0;
      for(const candidate of files){
        const type=types[candidate.name.split('.').pop()?.toLowerCase()];
        if(!type||!candidate.size)continue;
        const parts=candidate.webkitRelativePath.split('/');
        if(parts.slice(1,-1).includes('封面'))continue;
        const name=parts.slice(1,-1).join(' / ')||'其他壁纸';
        if(!albums.has(name))albums.set(name,[]);
        albums.get(name).push({candidate,type});count++;
      }
      const order=['清晨','白天','黄昏','夜晚','昼夜渐变'];
      const rank=file=>{const rank=order.indexOf(file.name.replace(/\.[^.]+$/,''));return rank<0?order.length:rank;};
      for(const [name,items] of albums){
        const field=document.createElement('fieldset'),title=document.createElement('legend');
        title.textContent=name;field.append(title);
        items.sort((a,b)=>rank(a.candidate)-rank(b.candidate)||a.candidate.name.localeCompare(b.candidate.name,'zh-CN'));
        for(const {candidate,type} of items){
          const button=document.createElement('button');
          button.type='button';button.textContent=candidate.name.replace(/\.[^.]+$/,'');button.title=candidate.name;
          button.setAttribute('aria-pressed','false');
          button.onclick=()=>{
            if(busy)return;
            hidePreview();choice=candidate;selectedButton=button;
            button.setAttribute('aria-pressed','true');preview.hidden=false;
            previewName.textContent=name+' · '+button.textContent;
            previewURL=URL.createObjectURL(candidate.type===type?candidate:candidate.slice(0,candidate.size,type));
            const media=type.startsWith('video/')?previewVideo:previewImage;
            media.hidden=false;media.src=previewURL;
          };
          field.append(button);
        }
        groups.append(field);
      }
      galleryStatus.textContent=count?'找到 '+count+' 款，点任意一款预览。':'没有找到支持的图片或视频。';
    },listen);
    apply.addEventListener('click',()=>{if(choice&&!busy)void saveFile(choice);},listen);
    dialog.addEventListener('close',hidePreview,listen);

    reset.addEventListener('click',async()=>{
      if(busy)return;
      ++generation;setBusy(true);
      try{await store('delete');if(dialog.isConnected){applyAppearanceMode('wallpaper');show(undefined);report('已恢复默认背景。');}}
      catch{report('未能清除设置，请重试。',true);}
      finally{setBusy(false);}
    });
    applyAppearanceMode(appearanceMode,false);
    window.addEventListener('storage',e=>{if(e.key==='bf.appearance.mode')applyAppearanceMode(e.newValue,false)},listen);
    const startGeneration=generation;
    store('get').then(value=>{if(dialog.isConnected&&generation===startGeneration)show(value);}).catch(()=>playback());
    pause.addEventListener('change',()=>{try{localStorage.setItem('bf.appearance.pause',pause.checked?'1':'0');}catch{}playback();});
    reduce.addEventListener('change',resumeScene,listen);
    dispose=()=>{lifecycle.abort();cancelResume();hidePreview();clearMedia();inherited?.pause();delete dialog.dataset.wired;};
    resumeScene();
  }
  setup();
  window.addEventListener('pageshow',setup);
  document.addEventListener('swup:page:view',setup);
  // Swup may replace the main container without firing the legacy event.
  new MutationObserver(()=>{const dialog=document.getElementById('bf-appearance');if(dialog ? !dialog.dataset.wired : !!dispose)setup();}).observe(document.body,{childList:true,subtree:true});
})();
