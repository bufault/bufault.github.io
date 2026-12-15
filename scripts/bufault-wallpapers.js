'use strict'
const fs=require('node:fs')
const path=require('node:path')
const escape=text=>String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
function items(){
 const data=hexo.locals.get('data')?.['published-wallpapers']
 if(!Array.isArray(data))return []
 const ids=new Set()
 return data.filter(x=>{
  if(!x||typeof x.id!=='string'||!/^[a-z0-9-]+$/.test(x.id)||ids.has(x.id)||
    !['title','group','option','credit','sourceURL'].every(k=>typeof x[k]==='string')||
    !/^https:\/\/(steamcommunity\.com|waiting\.org\.cn)\//.test(x.sourceURL))return false
  if(x.video!=='/media/wallpapers/'+x.id+'.mp4'||x.poster!=='/media/wallpapers/'+x.id+'.jpg')return false
  if(![x.video,x.poster].every(f=>fs.existsSync(path.join(hexo.source_dir,f.slice(1)))))return false
  ids.add(x.id);return true
 })
}
hexo.extend.generator.register('bf-public-wallpapers',()=>{
 const list=items()
 if(!list.length)return []
 const preferred=list.find(x=>x.id==='elaina')||list[0]
 const groups=new Map()
 for(const item of list){
  if(!groups.has(item.group))groups.set(item.group,[])
  groups.get(item.group).push(item)
 }
 const choices=[...groups].map(([group,rows])=>`<fieldset><legend>${escape(group)}</legend>${rows.map(x=>`<button type="button" data-id="${x.id}" aria-pressed="${x.id===preferred.id}">${escape(x.option)}</button>`).join('')}</fieldset>`).join('')
 const page=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>壁纸库 · bufault</title><link rel="stylesheet" href="/wallpapers/catalog.css"><script src="/wallpapers/catalog.js" defer></script></head>
 <body><div class="wall" aria-hidden="true"><img id="still" src="${preferred.poster}" alt=""><video id="movie" muted loop playsinline preload="none"></video></div>
 <header><a href="/">bufault</a><a href="/">回首页 ↗</a></header>
 <main><section class="control" aria-labelledby="choose"><h1 id="choose">首页壁纸库</h1><div class="wallpaper-options">${choices}</div>
 <p id="description"></p><p id="credit"></p><div class="actions"><button id="motion" type="button" aria-pressed="false">暂停预览</button><button id="apply" type="button">用在我的首页 ↗</button></div>
 <p id="status" role="status"></p><p>选择只保存在当前浏览器，不会更改访客看到的默认壁纸。</p></section>
 <section class="sample"><img src="/images/avatar.jpg" alt="" width="54" height="54"><p class="label">BUFAULT / JOURNAL</p><h2>浮士德的学习手记</h2><p>今天学到哪，就记到哪。</p><nav><a href="/docs/">继续学习 ↗</a><a href="/archives/">最近文章 ↗</a></nav></section></main>
 <script id="bf-wallpaper-data" type="application/json">${JSON.stringify(list).replace(/</g,'\\u003c')}</script></body></html>`
 return [{path:'wallpapers/index.html',data:page}]
})
