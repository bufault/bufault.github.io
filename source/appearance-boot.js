(() => {
 const root=document.documentElement;
 try{
   const glass=localStorage.getItem('bf.appearance.glass');
   if(['clear','mist','quiet'].includes(glass))root.dataset.bfGlass=glass;
 }catch{}

 // Set the wallpaper shell before first paint; picture and IndexedDB can arrive later.
 const path=location.pathname;
 let globalMode='wallpaper';try{globalMode=localStorage.getItem('bf.appearance.mode')||globalMode;}catch{}
 if((path==='/'||path==='/index.html')&&globalMode==='vscode')root.dataset.bfVscode='1';
 if(path!=='/'&&path!=='/index.html'&&!path.startsWith('/wallpaper-lab/')&&!path.startsWith('/design-lab/')){
   const scope=path.match(/^\/(docs|archives|categories|tags|about|write)(?:\/|$)/)?.[1]||'article';
   let mode='follow',glass='mist';
   try{
     mode=localStorage.getItem('bf.scene.'+scope+'.mode')||mode;
     glass=localStorage.getItem('bf.scene.'+scope+'.glass')||glass;
   }catch{}
   let darkParent=false;
   if(scope==='write'&&mode==='follow'&&window.parent!==window){try{darkParent=!!parent.document.documentElement.dataset.bfVscode;}catch{}}
   if(mode==='vscode'||mode==='follow'&&(globalMode==='vscode'||darkParent)){root.dataset.bfVscode='1';}
   else if(mode!=='original'){
     // In the embedded editor, the already-visible reader wallpaper is the first frame.
     let inherits=false;
     if(scope==='write'&&mode==='follow'&&window.parent!==window){
       try{inherits=parent.document.documentElement.dataset.bfInnerScene==='follow'&&localStorage.getItem('bf.scene.write.pause')!=='1';}catch{}
     }
     root.dataset.bfInnerScene=inherits?'parent':'pending';
     root.dataset.bfInnerGlass=['clear','mist','quiet'].includes(glass)?glass:'mist';
   }
 }

 const reduced=matchMedia('(prefers-reduced-motion: reduce)');

 // The masthead logo, title and Home link should not reload an already-open homepage.
 let homeScrollUntil=0,homeNavUntil=0;
 window.addEventListener('click',event=>{
   if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   const link=event.target.closest?.('.navbar-container a[href],.docs-return[href]');
   if(!link||link.hasAttribute('download')||(link.target&&link.target!=='_self'))return;
   const sameHome=pathname=>pathname==='/'||pathname==='/index.html';
   const target=new URL(link.href,location.href);
   if(target.origin!==location.origin||!sameHome(target.pathname)||target.search||target.hash)return;
   if(!sameHome(location.pathname)&&performance.now()>=homeNavUntil){
     homeNavUntil=performance.now()+1400;
     return;
   }
   event.preventDefault();
   event.stopImmediatePropagation();
   if(sameHome(location.pathname))document.body?.classList.remove('navbar-drawer-show');
   if(sameHome(location.pathname)&&scrollY>0&&performance.now()>=homeScrollUntil){
     homeScrollUntil=performance.now()+700;
     window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});
     window.addEventListener('scrollend',()=>{homeScrollUntil=0;},{once:true});
   }
 },true);

 const area=path=>path==='/'?0:({docs:1,archives:2,categories:3,tags:4,about:5,write:6})[path.split('/')[1]]??7;
 const easing='cubic-bezier(.25,.60,.30,1)';
 let cross=null,local=null,direction=1,revealed=false;
 function stopLocal(){
   local?.cancel();
   local=null;
 }
 function prepare(transition,activation){
   stopLocal();
   root.classList.remove('bf-route-enter');
   if(!transition)return;
   cross=transition;
   transition.ready.catch(()=>{});
   transition.updateCallbackDone.catch(()=>{});
   transition.finished.catch(()=>{}).finally(()=>{if(cross===transition)cross=null;});
   if(reduced.matches||document.hidden){transition.skipTransition();return;}
   const from=activation?.from,to=activation?.entry;
   if(!from||!to){root.dataset.bfSlide='forward';return;}
   const backward=activation.navigationType==='traverse'
     ? to.index<from.index
     : area(new URL(to.url,location.href).pathname)<area(new URL(from.url,location.href).pathname);
   root.dataset.bfSlide=backward?'back':'forward';
 }
 window.addEventListener('pageswap',event=>prepare(event.viewTransition,event.activation));
 window.addEventListener('pagereveal',event=>{
   if(event.viewTransition){revealed=true;prepare(event.viewTransition,window.navigation?.activation);}
 });
 window.addEventListener('pageshow',event=>{
   homeNavUntil=0;
   if(event.persisted||reduced.matches)return;
   requestAnimationFrame(()=>{
     if(revealed||reduced.matches)return;
     try{
       const from=new URL(document.referrer),nav=performance.getEntriesByType('navigation')[0];
       if(from.origin===location.origin&&nav?.type==='navigate'&&area(from.pathname)!==area(location.pathname)){
         root.classList.add('bf-route-enter');
         setTimeout(()=>root.classList.remove('bf-route-enter'),600);
       }
     }catch{}
   });
 });
 window.addEventListener('pagehide',stopLocal);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopLocal();});
 reduced.addEventListener('change',()=>{if(reduced.matches){cross?.skipTransition();stopLocal();}});
 window.bfMotionReduced=()=>reduced.matches;
 window.bfReveal=(element,{axis='x',duration=440,distance=14}={})=>{
   if(!element?.animate||reduced.matches||document.hidden)return;
   if(cross){cross.skipTransition();cross=null;}
   const same=local?.effect?.target===element;
   const start=same?getComputedStyle(element):null;
   const opacity=start?.opacity??.74;
   const transform=start?.transform??(axis==='y'?'translateY('+distance+'px)':'translateX('+direction*distance+'px)');
   stopLocal();
   const animation=element.animate([{opacity,transform},{opacity:1,transform:'none'}],{duration,easing});
   local=animation;
   animation.finished.catch(()=>{}).finally(()=>{if(local===animation)local=null;});
 };
 // Update the DOM and ARIA state immediately. Animate the live pane, not a delayed snapshot.
 window.bfSlide=(update,nextDirection=1)=>{
   if(typeof update!=='function')return;
   const old=direction;
   direction=nextDirection<0?-1:1;
   try{return update();}finally{direction=old;}
 };
})();
