// Playback progress is per browser tab, so different tabs do not fight over time.
const storeKey='bf.wallpaper.progress.v1';
const tracked=new WeakMap();
const entries=new Map();
try{
 for(const [k,value] of Object.entries(JSON.parse(sessionStorage.getItem(storeKey)||'{}')).slice(-32)){
  if(typeof value==='number'&&Number.isFinite(value)&&value>0.08)entries.set(k,value);
 }
}catch{}
const choices={elaina:['伊蕾娜·夜晚',1824151],rain:['雨景',263974],orcharda:['伊蕾娜·果园春色',2470130]};
export function featured(record){
 if(!record)return null;
 const id=Object.hasOwn(choices,record.catalogId)?record.catalogId:Object.keys(choices).find(k=>record.name===choices[k][0]&&record.blob?.size===choices[k][1]);
 return id?{video:'/media/wallpapers/'+id+'.mp4',poster:'/media/wallpapers/'+id+'.jpg'}:null;
}
export function blobKey(record){return 'blob:'+String(record?.name||'')+':'+String(record?.blob?.size||0);}
export function save(video){
 const state=video&&tracked.get(video);
 if(!state||video.readyState<1||video.seeking||video.currentTime<=0.08||!Number.isFinite(video.currentTime))return;
 entries.delete(state.key);entries.set(state.key,video.currentTime);
 if(entries.size>32)entries.delete(entries.keys().next().value);
 try{sessionStorage.setItem(storeKey,JSON.stringify(Object.fromEntries(entries)));}catch{}
}
export function track(video,key){
 if(!video||!key)return;
 const old=tracked.get(video);
 if(old?.key===key)return;
 old?.controller.abort();
 const controller=new AbortController(), signal=controller.signal;
 const state={key,controller,last:0};tracked.set(video,state);
 video.addEventListener('loadedmetadata',()=>{
  const last=entries.get(key), duration=video.duration;
  if(last>0.08&&Number.isFinite(duration)&&duration>0.22){
   const time=last%duration;
   if(time>0.08)try{video.currentTime=Math.min(time,duration-.12);}catch{}
  }
 },{signal});
 video.addEventListener('timeupdate',()=>{
  const now=Date.now();if(now-state.last>900){state.last=now;save(video);}
 },{signal});
 video.addEventListener('pause',()=>save(video),{signal});
}
