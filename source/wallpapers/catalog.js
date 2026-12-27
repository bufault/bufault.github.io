(async () => {
 const clock=await import('/wallpaper-resume.js').catch(()=>null);
 const list=JSON.parse(document.getElementById('bf-wallpaper-data').textContent);
 const byId=new Map(list.map(x=>[x.id,x]));
 const $=id=>document.getElementById(id);
 const still=$('still'),movie=$('movie'),buttons=[...document.querySelectorAll('button[data-id]')];
 const motion=$('motion'),apply=$('apply'),status=$('status'),credit=$('credit');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let current,paused=reduce.matches,busy=false;
 const report=message=>{status.textContent=message};
 const mayPlay=()=>!paused&&!document.hidden&&!navigator.connection?.saveData;
 function play(){
  motion.setAttribute('aria-pressed',String(paused));
  motion.textContent=paused?'播放预览':'暂停预览';
  if(!current||!mayPlay()){movie.pause();return;}
  if(movie.getAttribute('src')!==current.video)movie.src=current.video;
  movie.play().catch(()=>{});
 }
 function select(item){
  if(!item||busy)return;
  if(item===current){play();return;}
  clock?.save(movie);
  movie.pause();movie.classList.remove('playing');movie.removeAttribute('src');movie.load();
  current=item;clock?.track(movie,item.video);still.src=item.poster;
  $('description').textContent=item.title;
  const source=document.createElement('a');source.href=item.sourceURL;source.textContent='作品来源';
  credit.replaceChildren(document.createTextNode(item.credit+' · '),source);
  for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.id===item.id));
  report('');play();
 }
 function remember(item,blob,poster){
  return new Promise((resolve,reject)=>{
   const request=indexedDB.open('bufault-appearance',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('settings');
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(new Error('浏览器存储暂不可用'));
   request.onsuccess=()=>{
    const db=request.result;
    try{
     const t=db.transaction('settings','readwrite');
     t.oncomplete=()=>{db.close();resolve();};
     t.onabort=t.onerror=()=>{db.close();reject(t.error);};
     t.objectStore('settings').put(clock?{name:item.title,catalogId:item.id}:{name:item.title,blob,poster},'wallpaper');
    }catch(error){db.close();reject(error);}
   };
  });
 }
 async function loadFile(url,type){
  const response=await fetch(url,{credentials:'same-origin'});
  if(!response.ok)throw Error('壁纸暂不可用，请稍后再试。');
  const blob=await response.blob();
  return blob.type===type?blob:blob.slice(0,blob.size,type);
 }
 apply.addEventListener('click',async()=>{
  if(!current||busy)return;
  busy=true;apply.disabled=true;buttons.forEach(b=>b.disabled=true);report('正在保存到此浏览器…');
  try{
   const item=current;
   clock?.save(movie);
   const [blob,poster]=clock?[]:await Promise.all([loadFile(item.video,'video/mp4'),loadFile(item.poster,'image/jpeg')]);
   await remember(item,blob,poster);try{localStorage.setItem('bf.appearance.mode','wallpaper');}catch{}location.assign('/');
  }catch(error){
   report(error?.name==='QuotaExceededError'?'浏览器存储空间不足。':error?.message||'未能保存壁纸。');
   busy=false;apply.disabled=false;buttons.forEach(b=>b.disabled=false);
  }
 });
 buttons.forEach(b=>b.addEventListener('click',()=>select(byId.get(b.dataset.id))));
 movie.addEventListener('playing',()=>movie.classList.add('playing'));
 motion.addEventListener('click',()=>{paused=!paused;play();});
 reduce.addEventListener('change',()=>{paused=reduce.matches;play();});
 document.addEventListener('visibilitychange',play);
 window.addEventListener('pagehide',()=>{clock?.save(movie);movie.pause();});
 select(byId.get('elaina')||list[0]);
})();
