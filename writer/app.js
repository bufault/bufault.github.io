import MarkdownIt from 'markdown-it'
import {load,dump,JSON_SCHEMA} from 'js-yaml'
import Sortable from 'sortablejs'
const templates=/*TEMPLATES*/[]
const $=id=>document.getElementById(id), md=new MarkdownIt({html:false})
const fields=['title','kind','tags','body'],repo='bufault.github.io',drafts='bufault-drafts',outlinePath='/contents/source/_data/docs-outline.yml',groupOrder=['知识点笔记','错题记录','阶段总结']
const prefix='bf.note.2.',tokenKey='bf.pat.1',id=()=>Date.now()+'-'+Math.random().toString(36).slice(2,9)
let note,token='',busy=false,mode='write',arrangeSortables=[],arrangeSyncTimer=0
const arrange={loaded:false,loading:false,saving:false,error:'',status:'',chapters:[],notesByFile:new Map(),eligible:[],outlineSha:'',baseline:'[]',dirty:false,history:[],requestId:0,focusChapterId:''}
const status=s=>$('status').textContent=s
const storedToken=()=>{try{return localStorage.getItem(tokenKey)||''}catch{return ''}}
const storeToken=v=>{try{v?localStorage.setItem(tokenKey,v):localStorage.removeItem(tokenKey);return true}catch{return false}}
const encode=s=>btoa(Array.from(new TextEncoder().encode(s),n=>String.fromCharCode(n)).join(''))
const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s),c=>c.charCodeAt(0)))
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const safe=s=>typeof s==='string'&&s.length<250&&!/[\\/\0]/.test(s)&&s.endsWith('.md')
const query=new URLSearchParams(location.search)
const editFile=query.get('edit')||''
const startInArrange=query.get('view')==='arrange'
let pendingEdit=editFile&&safe(editFile)?editFile:''
if(startInArrange)pendingEdit=''
function preview(){
 const title=document.createElement('h1')
 title.textContent=$('title').value||'未命名笔记'
 $('view').innerHTML=md.render($('body').value)
 $('view').prepend(title)
 $('view').querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'})
}
function save(){
 for(const f of fields)note[f]=$(f).value
 note.modified=Date.now()
 try{localStorage.setItem(prefix+note.id,JSON.stringify(note));localStorage.setItem('bf.current',note.id);status('已存本机 · '+note.body.length+' 字符');return true}
 catch{status('本机存储已满或不可用，请复制备份');return false}
}
function show(n,options={}){
 note=n||{id:id()}
 note.file ||= 'note-'+note.id+'.md'
 if(!safe(note.file))throw Error('文件名无效')
 for(const f of fields)$(f).value=note[f]||''
 if($('kind').selectedIndex<0)$('kind').value='普通文章'
 $('paper').classList.remove('preview');$('switch').textContent='预览'
 preview();if(options.persist!==false)save();$('box').close()
}
function modal(section,name){
 for(const s of ['settings','library','fallback'])$(s).hidden=s!==section
 $('caption').textContent=name;$('msg').textContent=''
 if(!$('box').open)$('box').showModal()
}
function auth(){$('remember').checked=!!storedToken();modal('settings','连接 GitHub')}
function run(fn){return async()=>{
 if(busy)return
 busy=true
 $('paper').inert=true;document.querySelector('.meta').inert=true
 try{await fn()}catch(e){if($('box').open)$('msg').textContent=e.message;else status(e.message)}
 finally{busy=false;$('paper').inert=false;document.querySelector('.meta').inert=false}
}}
async function api(project,path='',data,method){
 const r=await fetch('https://api.github.com/repos/bufault/'+project+path,{method:method||(data?'PUT':'GET'),cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
 if(!r.ok){const e=Error(({401:'令牌无效或已过期',403:'没有读写权限或请求过于频繁',404:'未找到仓库或文件，请检查授权',409:'版本已变动，请先备份，再重新打开最新版本',422:'文件已存在或数据无效，请检查版本'})[r.status]||'GitHub 请求失败 '+r.status);e.status=r.status;throw e}
 return r.json()
}
async function checkToken(value){
 const old=token;token=value
 try{
  if(!(await api(repo)).permissions?.push)throw Error('账号无推送权限')
 }catch(e){token=old;throw e}
}
async function privateRepo(){
 const info=await api(drafts)
 if(!info.private||info.full_name!=='bufault/'+drafts)throw Error('草稿仓库必须是 bufault 的私有仓库')
}
function front(){
 const meta={...note.meta,title:note.title.trim(),date:note.meta?.date||new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' '),tags:note.tags.split(/[,，]/).map(t=>t.trim()).filter(Boolean)}
 if(!note.meta)meta.thumbnail='/images/hutao-m3m98y.png'
 if(note.kind!=='普通文章')meta.categories=[note.kind]
 else if(templates.length&&['知识点笔记','错题记录','阶段总结'].includes([meta.categories].flat()[0]))delete meta.categories
 return '---\n'+dump(meta,{lineWidth:-1,noRefs:true})+'---\n\n'+note.body
}
function insert(a,b=''){
 const t=$('body'),start=t.selectionStart,s=t.value.slice(start,t.selectionEnd)
 t.setRangeText(a+s+b,start,t.selectionEnd,'end')
 t.setSelectionRange(start+a.length,start+a.length+s.length)
 t.focus();save();preview()
}
for(const f of fields)$(f).oninput=()=>{save();preview()}
$('tpl').onclick=()=>{const v=templates[$('kind').selectedIndex];if(!v)return status('普通文章无模板');const t=$('body');t.setSelectionRange(t.value.length,t.value.length);insert((t.value?'\n\n':'')+v+'\n\n')}
$('heading').onclick=()=>insert('\n## ')
$('bold').onclick=()=>insert('**','**')
$('code').onclick=()=>insert('\n~~~java\n','\n~~~\n')
$('switch').onclick=()=>{$('switch').textContent=$('paper').classList.toggle('preview')?'编辑':'预览'}
$('picture').onclick=()=>$('pick').click()
async function image(file){
 if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type))return status('请选择 PNG、JPEG 或 WebP')
 const current=note
 const r=new FileReader()
 r.onload=()=>{
 if(note!==current)return
 if(r.result.length+new TextEncoder().encode(note.body).length>940000)return status('图片过大，请用较小的截图或图片链接')
 insert('\n![插图]('+r.result+')\n')
 }
 r.readAsDataURL(file)
}
$('pick').onchange=()=>{image($('pick').files[0]);$('pick').value=''}
$('body').onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();image(e.clipboardData.files[0])}}
$('close').onclick=()=>$('box').close()
$('box').onclose=()=>{$('pat').value=''}
$('auth').onclick=auth
$('logout').onclick=()=>{
 if(mode==='arrange'&&arrange.dirty&&!confirm('目录编排还有未保存的修改，断开连接会丢掉这些修改。继续？'))return
 token='';storeToken('');$('auth').textContent='连接 GitHub';$('box').close();status('已断开并清除本机令牌')
 if(mode==='arrange'){
  arrange.requestId++
  arrange.loading=false
  arrange.loaded=false
  arrange.error=''
  arrange.status=''
  arrange.chapters=[]
  arrange.eligible=[]
  arrange.notesByFile=new Map()
  arrange.history=[]
  arrange.dirty=false
  renderArrange()
 }
}
$('login').onclick=run(async()=>{
 const value=$('pat').value.trim();$('pat').value=''
 if(!/^github_pat_[a-zA-Z0-9_]+$/.test(value))throw Error('请使用 GitHub 细粒度令牌')
 await checkToken(value)
 const remember=$('remember').checked,saved=remember?storeToken(value):(storeToken(''),true)
 $('auth').textContent='已连接';$('box').close();status(saved?(remember?'已连接 GitHub（本机已记住）':'已连接 GitHub'):'已连接 GitHub，但浏览器不允许记住令牌')
 if(mode==='arrange')await loadArrange()
 else await openPendingEdit()
})
$('new').onclick=run(()=>{if(save())show()})
$('copy').onclick=run(async()=>{
 const s=front()
 try{await navigator.clipboard.writeText(s);status('已复制 Markdown')}catch{status('请手动复制')}
 modal('fallback','Markdown 全文')
 $('full').value=s;$('full').select()
 $('manual').href=note.sha?'https://github.com/bufault/'+repo+'/edit/main/source/_posts/'+encodeURIComponent(note.file):'https://github.com/bufault/'+repo+'/new/main/source/_posts?filename='+encodeURIComponent(note.file)
 $('manual').textContent=note.sha?'去 GitHub 修改原文 ↗':'去 GitHub 新建文件 ↗'
})
function row(text,fn,del){
 const item=document.createElement('div');item.className='item'
 const open=document.createElement('button');open.type='button';open.textContent=text;open.onclick=run(fn);item.append(open)
 if(del){const remove=document.createElement('button');remove.type='button';remove.className='remove';remove.textContent='删除';remove.setAttribute('aria-label','删除 '+text);remove.onclick=run(del);item.append(remove)}
 $('list').append(item)
}
function delLocal(n){
 if(!confirm('删除本机草稿《'+(n.title||'未命名笔记')+'》？只删除这台设备上的副本。'))return
 localStorage.removeItem(prefix+n.id)
 if(localStorage.getItem('bf.current')===n.id){localStorage.removeItem('bf.current');show({id:id()})}
 local();status('已删除本机草稿')
}
function local(){
 $('list').replaceChildren();$('msg').textContent=''
 Object.keys(localStorage).filter(k=>k.startsWith(prefix))
  .map(k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}})
  .filter(n=>n&&n.id)
  .sort((a,b)=>b.modified-a.modified)
  .forEach(n=>row((n.title||'未命名笔记')+' · '+new Date(n.modified).toLocaleString(),()=>show(n),()=>delLocal(n)))
}
$('files').onclick=run(()=>{if(save()){modal('library','笔记库');local()}})
$('local').onclick=run(local)
const directory='/contents/source/_posts/'
function parsePost(s,file,sha){
 const m=s.replace(/^\uFEFF/,'').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
 if(!m)throw Error('无法读取文章头部，请在 GitHub 修改')
 const meta=load(m[1],{schema:JSON_SCHEMA})
 const kind=[meta.categories].flat()[0]
 if(!meta||meta.password||meta.hidden||meta.published===false||[meta.categories].flat().length>1)throw Error('此类文章请在 GitHub 修改')
 return {id:id(),file,sha,meta,title:meta.title,kind:['知识点笔记','错题记录','阶段总结'].includes(kind)?kind:'普通文章',tags:[meta.tags||[]].flat().join('，'),body:s.slice(s.indexOf(m[0])+m[0].length).replace(/^\r?\n/,'')}
}
async function openPublished(file){
 if(!token)return auth()
 if(!safe(file))throw Error('文件名无效')
 status('正在读取已发布文章…')
 const data=await api(repo,directory+encodeURIComponent(file)+'?ref=main')
 if(!data.content)throw Error('文件过大，请在 GitHub 编辑')
 show(parsePost(decode(data.content),file,data.sha),{persist:false})
 status('正在编辑已发布文章')
}
async function openPendingEdit(){
 if(!pendingEdit)return
 const file=pendingEdit
 await openPublished(file)
 pendingEdit=''
 history.replaceState(null,'',location.pathname)
}
async function deleteDraft(f){
 if(!confirm('删除私有草稿 '+f.name+'？本机草稿副本不受影响。'))return
 if(!token)return auth()
 await privateRepo()
 await api(drafts,'/contents/'+encodeURIComponent(f.name),{message:'Delete private draft',branch:'main',sha:f.sha},'DELETE')
 if(note.cloudName===f.name){delete note.cloudName;delete note.cloudSha;save()}
 status('已删除私有草稿 · '+f.name)
 await loadLibrary(true)
}
async function deletePost(f){
 if(!confirm('从公开博客删除 '+f.name+'？\n这会从公开仓库移除文章并触发网站更新，删除后需要重新发布才能恢复。'))return
 if(!token)return auth()
 await api(repo,directory+encodeURIComponent(f.name),{message:'Delete '+f.name,branch:'main',sha:f.sha},'DELETE')
 if(note.file===f.name){delete note.sha;save()}
 status('已删除公开文章 · 等待 GitHub 部署')
 await loadLibrary(false)
}
async function loadLibrary(cloud){
 if(!token)return auth()
 $('list').replaceChildren();$('msg').textContent='读取中…'
 if(cloud)await privateRepo()
 const project=cloud?drafts:repo,path=cloud?'/contents/':directory
 const files=await api(project,path+'?ref=main')
 $('msg').textContent=''
 for(const f of files.filter(f=>f.type==='file'&&(cloud?/^draft-[a-z0-9-]+\.json$/.test(f.name):safe(f.name)))){
   row(f.name,async()=>{
   if(cloud)await privateRepo()
   const data=await api(project,path+encodeURIComponent(f.name)+'?ref=main')
   if(!data.content)throw Error('文件过大，请在 GitHub 编辑')
   const raw=decode(data.content)
   if(!cloud)return show(parsePost(raw,f.name,data.sha),{persist:false})
   const n=JSON.parse(raw)
   if(!safe(n.file))throw Error('无效的草稿')
   show({...n,id:id(),cloudName:f.name,cloudSha:data.sha})
  },()=>cloud?deleteDraft(f):deletePost(f))
 }
 if(!$('list').children.length)$('msg').textContent=cloud?'暂无私有草稿':'暂无已发布文章'
}
for(const cloud of [false,true])$(cloud?'remote':'posts').onclick=run(()=>loadLibrary(cloud))
$('cloud').onclick=run(async()=>{
 if(!token)return auth()
 if(!note.title.trim())throw Error('先写个标题吧')
 status('正在检查私有仓库…')
 await privateRepo()
 const name=note.cloudName||'draft-'+note.id+'.json'
 if(!/^draft-[a-z0-9-]+\.json$/.test(name))throw Error('草稿名无效')
 const content=encode(JSON.stringify(note))
 if(content.length>1300000)throw Error('草稿太大，请减少图片')
 const r=await api(drafts,'/contents/'+name,{message:'Save private draft',branch:'main',sha:note.cloudSha,content})
 note.cloudName=name;note.cloudSha=r.content.sha;save();status('私有草稿已保存 · '+name)
})
$('publish').onclick=run(async()=>{
 if(!token)return auth()
 if(!note.title.trim()||!note.body.trim()||!safe(note.file))throw Error('请检查标题、正文和文件名')
 if(!confirm('将《'+note.title+'》及文中图片提交到公开仓库并更新网站？'))return
 const raw=front(),content=encode(raw)
 if(content.length>1300000)throw Error('文章过大，请减少图片')
 status('正在提交…')
 const r=await api(repo,directory+encodeURIComponent(note.file),{message:'Update '+note.file,branch:'main',sha:note.sha,content})
 note.sha=r.content.sha;note.meta=parsePost(raw,note.file,note.sha).meta
 save();status('已提交 · 等待 GitHub 部署')
})
function arrangeSafeId(value){
 return typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value)
}
function freshArrangeId(){
 let value
 do{value='ch-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}while(arrange.chapters.some(chapter=>chapter.id===value))
 return value
}
function currentArrangeJson(){
 return JSON.stringify(arrange.chapters.map(chapter=>({id:chapter.id,title:(chapter.title||'').trim(),notes:chapter.notes})))
}
function snapshotArrange(){
 return JSON.stringify(arrange.chapters.map(chapter=>({id:chapter.id,title:chapter.title,notes:[...chapter.notes]})))
}
function pushArrangeHistory(){
 if(!arrange.loaded||arrange.loading||arrange.saving)return
 arrange.history.push(snapshotArrange())
 if(arrange.history.length>30)arrange.history.shift()
}
function arrangeChapter(id){
 return arrange.chapters.find(chapter=>chapter.id===id)
}
function updateArrangeControls(){
 const ready=!!token&&arrange.loaded&&!arrange.loading&&!arrange.saving&&!arrange.error
 $('arrangeSave').disabled=!ready||!arrange.dirty
 $('arrangeUndo').disabled=!ready||!arrange.history.length
 $('arrangeRefresh').disabled=!token||arrange.loading||arrange.saving
 $('arrangeAdd').disabled=!ready
 $('arrangeWorkspace').inert=arrange.loading||arrange.saving
 const target=$('arrangeStatus')
 let text=''
 if(arrange.loading)text='正在读取目录清单和笔记…'
 else if(arrange.saving)text='正在保存…'
 else if(arrange.error)text=''
 else if(arrange.status)text=arrange.status
 else if(arrange.dirty)text='有未保存的修改'
 else if(arrange.loaded)text='已同步'
 target.textContent=text
 target.classList.toggle('error',/失败|未覆盖|格式有误/.test(text))
}
function markArrangeDirty(resetStatus=true){
 arrange.dirty=currentArrangeJson()!==arrange.baseline
 if(resetStatus)arrange.status=''
 updateArrangeControls()
}
function showArrangeNotice(message,action,label){
 const notice=$('arrangeNotice')
 notice.hidden=false
 notice.replaceChildren()
 const text=document.createElement('p')
 text.textContent=message
 notice.append(text)
 if(action){
  const button=document.createElement('button')
  button.type='button'
  button.dataset.action=action
  button.textContent=label
  notice.append(button)
 }
 $('arrangeWorkspace').hidden=true
}
function destroyArrangeSortables(){
 for(const instance of arrangeSortables){try{instance.destroy()}catch{}}
 arrangeSortables=[]
}
function mapLimit(items,limit,fn){
 const output=new Array(items.length)
 let next=0
 const workers=Array.from({length:Math.min(limit,items.length)},async()=>{
  while(next<items.length){
   const index=next++
   output[index]=await fn(items[index])
  }
 })
 return Promise.all(workers).then(()=>output)
}
function parseArrangeFrontmatter(raw,file){
 const match=raw.replace(/^\uFEFF/,'').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
 if(!match)return null
 let meta
 try{meta=load(match[1],{schema:JSON_SCHEMA})||{}}catch{return null}
 const categories=[meta.categories??[]].flat(Infinity).map(String)
 const kind=groupOrder.find(group=>categories.includes(group))
 if(!kind||meta.hidden||meta.password||meta.published===false||meta.docs===false)return null
 const timestamp=Date.parse(meta.date??'')
 if(Number.isFinite(timestamp)&&timestamp>Date.now())return null
 const fallback=file.split('/').pop().replace(/\.md$/i,'')
 const title=String(meta.title||fallback).replace(/[\r\n]/g,' ')
 return {file,title,type:kind,timestamp:Number.isFinite(timestamp)?timestamp:0}
}
async function fetchEligibleArrangeNotes(){
 const tree=await api(repo,'/git/trees/main?recursive=1')
 const prefix='source/_posts/'
 const files=(tree.tree||[]).filter(entry=>entry.type==='blob'&&entry.path.startsWith(prefix)&&/\.md$/i.test(entry.path))
 const notes=await mapLimit(files,5,async entry=>{
  try{
   const data=await api(repo,'/contents/'+entry.path.split('/').map(encodeURIComponent).join('/')+'?ref=main')
   if(!data.content)return null
   return parseArrangeFrontmatter(decode(data.content),entry.path.slice(prefix.length))
  }catch(error){
   if(error.status===404)return null
   throw error
  }
 })
 return notes.filter(Boolean).sort((a,b)=>b.timestamp-a.timestamp||a.title.localeCompare(b.title,'zh'))
}
function normalizeArrangeOutline(raw){
 if(!raw.trim())return []
 let data
 try{data=load(raw,{schema:JSON_SCHEMA})||{}}catch(error){throw Error('目录清单格式有误：'+error.message)}
 const entries=Array.isArray(data.chapters)?data.chapters:[]
 const usedIds=new Set(),usedFiles=new Set(),chapters=[]
 for(const entry of entries){
  const object=entry&&typeof entry==='object'?entry:{title:entry}
  const title=String(object.title||object.name||'未命名章节').trim()||'未命名章节'
  let chapterId=arrangeSafeId(object.id)?object.id:''
  if(!chapterId||usedIds.has(chapterId)){
   do{chapterId='ch-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}while(usedIds.has(chapterId))
  }
  usedIds.add(chapterId)
  const notes=[]
  for(const ref of Array.isArray(object.notes)?object.notes:[]){
   if(typeof ref!=='string'||!ref.trim())continue
   const file=ref.trim().replaceAll('\\','/')
   if(usedFiles.has(file))continue
   usedFiles.add(file)
   notes.push(file)
  }
  chapters.push({id:chapterId,title,notes})
 }
 return chapters
}
async function readArrangeOutline(){
 try{
  const data=await api(repo,outlinePath+'?ref=main')
  return {chapters:normalizeArrangeOutline(data.content?decode(data.content):''),sha:data.sha||''}
 }catch(error){
  if(error.status===404)return {chapters:[],sha:''}
  throw error
 }
}
async function loadArrange(){
 if(!token){arrange.loaded=false;renderArrange();return}
 if(arrange.loading)return
 const request=++arrange.requestId
 arrange.loading=true
 arrange.error=''
 arrange.status=''
 arrange.loaded=false
 destroyArrangeSortables()
 renderArrange()
 try{
  const [outline,notes]=await Promise.all([readArrangeOutline(),fetchEligibleArrangeNotes()])
  if(request!==arrange.requestId)return
  arrange.chapters=outline.chapters
  arrange.outlineSha=outline.sha
  arrange.eligible=notes
  arrange.notesByFile=new Map(notes.map(note=>[note.file,note]))
  arrange.history=[]
  arrange.loaded=true
  arrange.baseline=currentArrangeJson()
  arrange.dirty=false
 }catch(error){
  if(request!==arrange.requestId)return
  arrange.loaded=false
  arrange.error=error.message
 }finally{
  if(request===arrange.requestId){arrange.loading=false;renderArrange()}
 }
}
function refreshArrange(){
 if(arrange.loading||arrange.saving)return
 if(arrange.dirty&&!confirm('目录编排还有未保存的修改，重新读取会丢掉这些修改。继续？'))return
 loadArrange()
}
async function saveArrange(){
 if(!token||!arrange.loaded||arrange.saving||arrange.loading)return
 const chapters=arrange.chapters.map(chapter=>({id:chapter.id,title:(chapter.title||'').trim()||'未命名章节',notes:[...chapter.notes]}))
 const raw='# 学习手册章节目录。由笔记工坊的「编排」维护。\n# 章节顺序、章节标题、每章包含的笔记及顺序，以本文件为准。\n'+dump({chapters},{lineWidth:-1,noRefs:true})
 arrange.saving=true
 arrange.status=''
 updateArrangeControls()
 try{
  const payload={message:'Update learning guide outline',branch:'main',content:encode(raw)}
  if(arrange.outlineSha)payload.sha=arrange.outlineSha
  const response=await api(repo,outlinePath,payload)
  if(response.content?.sha)arrange.outlineSha=response.content.sha
  arrange.chapters=chapters
  arrange.baseline=currentArrangeJson()
  arrange.dirty=false
  arrange.status='已保存，等待 GitHub 部署'
 }catch(error){
  arrange.status=error.status===409?'目录清单已在别处更新，这次没有覆盖。请刷新最新内容后再调整。':'保存失败：'+error.message
 }finally{
  arrange.saving=false
  renderArrange()
 }
}
function undoArrange(){
 if(!arrange.loaded||arrange.loading||arrange.saving||!arrange.history.length)return
 arrange.chapters=JSON.parse(arrange.history.pop())
 arrange.dirty=currentArrangeJson()!==arrange.baseline
 arrange.status=''
 renderArrange()
}
function addArrangeChapter(){
 if(!arrange.loaded||arrange.loading||arrange.saving)return
 pushArrangeHistory()
 const chapterId=freshArrangeId()
 arrange.chapters.push({id:chapterId,title:'新章节',notes:[]})
 arrange.focusChapterId=chapterId
 markArrangeDirty()
 renderArrange()
}
function arrangeOptions(chapterId,current){
 return arrange.chapters.map(chapter=>`<option value="${esc(chapter.id)}"${current&&chapter.id===chapterId?' selected':''}>${esc((chapter.title||'').trim()||'未命名章节')}</option>`).join('')
}
function noteRowHtml(file,chapterId,index,total,candidate){
 const meta=arrange.notesByFile.get(file)
 if(!meta){
  return `<article class="arrange-note invalid" data-file="${esc(file)}"><div class="arrange-note-main"><strong>清单里有一篇无效笔记</strong><small>${esc(file)} · 文件不存在或分类不符合</small></div><div class="arrange-note-actions"><button type="button" data-action="note-remove">移除</button></div></article>`
 }
 const options=candidate
  ?`<option value="">移动到章节…</option>${arrangeOptions('',false)}`
  :`<option value="">未编排</option>${arrangeOptions(chapterId,true)}`
 const disabled=candidate&&!arrange.chapters.length?' disabled':''
 const move=`<select data-role="move" aria-label="移动 ${esc(meta.title)}"${disabled}>${options}</select>`
 const arrows=candidate?'':`<button type="button" data-action="note-up" title="上移" aria-label="上移 ${esc(meta.title)}"${index===0?' disabled':''}>↑</button><button type="button" data-action="note-down" title="下移" aria-label="下移 ${esc(meta.title)}"${index===total-1?' disabled':''}>↓</button>`
 return `<article class="arrange-note" data-file="${esc(file)}"><span class="note-drag" aria-hidden="true">⋮⋮</span><div class="arrange-note-main"><strong>${esc(meta.title)}</strong><small><span class="arrange-kind">${esc(meta.type)}</span>${esc(file)}</small></div><div class="arrange-note-actions">${move}${arrows}</div></article>`
}
function chapterRowHtml(chapter,index,total){
 const rows=chapter.notes.map((file,noteIndex)=>noteRowHtml(file,chapter.id,noteIndex,chapter.notes.length,false)).join('')
 return `<section class="arrange-chapter" data-chapter-id="${esc(chapter.id)}"><div class="arrange-chapter-head"><span class="chapter-drag" aria-hidden="true">⋮⋮</span><input class="arrange-title" data-chapter-id="${esc(chapter.id)}" value="${esc(chapter.title)}" aria-label="章节标题" placeholder="章节标题"><span class="arrange-count">${chapter.notes.length} 篇</span><div class="arrange-chapter-actions"><button type="button" data-action="chapter-up" title="上移章节" aria-label="上移章节"${index===0?' disabled':''}>↑</button><button type="button" data-action="chapter-down" title="下移章节" aria-label="下移章节"${index===total-1?' disabled':''}>↓</button><button type="button" data-action="chapter-delete">删除</button></div></div><div class="arrange-notes" data-notes-list="chapter" data-chapter-id="${esc(chapter.id)}">${rows}</div>${chapter.notes.length?'':'<p class="arrange-empty small">还没有笔记，把候选区的笔记拖到这里。</p>'}</section>`
}
function renderArrangeLists(){
 destroyArrangeSortables()
 $('arrangeChapters').innerHTML=arrange.chapters.length
  ?arrange.chapters.map((chapter,index)=>chapterRowHtml(chapter,index,arrange.chapters.length)).join('')
  :'<p class="arrange-empty">还没有章节，点下面的「新建章节」开始。</p>'
 const placed=new Set()
 for(const chapter of arrange.chapters)for(const file of chapter.notes)placed.add(file)
 const candidates=arrange.eligible.filter(note=>!placed.has(note.file)).sort((a,b)=>b.timestamp-a.timestamp||a.title.localeCompare(b.title,'zh'))
 $('arrangeCandidates').innerHTML=candidates.map(note=>noteRowHtml(note.file,'',0,0,true)).join('')
 $('arrangeCandidatesEmpty').hidden=candidates.length>0
 $('arrangeCandidateCount').textContent=candidates.length+' 篇'
 setupArrangeSortables()
 if(arrange.focusChapterId){
  const input=$('arrangeChapters').querySelector(`.arrange-title[data-chapter-id="${arrange.focusChapterId}"]`)
  if(input){input.focus();if(input.select)input.select()}
  arrange.focusChapterId=''
 }
}
function queueArrangeSync(){
 clearTimeout(arrangeSyncTimer)
 arrangeSyncTimer=setTimeout(()=>{
  if(mode!=='arrange'||!arrange.loaded||arrange.loading||arrange.saving)return
  const elements=[...$('arrangeChapters').children].filter(element=>element.matches('.arrange-chapter'))
  if(!elements.length)return
  const old=new Map(arrange.chapters.map(chapter=>[chapter.id,chapter]))
  arrange.chapters=elements.map(element=>{
   const chapterId=element.dataset.chapterId
   const previous=old.get(chapterId)||{id:chapterId,title:'',notes:[]}
   const titleInput=element.querySelector('.arrange-title')
   return {
    id:chapterId,
    title:titleInput?.value??previous.title,
    notes:[...element.querySelectorAll('.arrange-notes[data-notes-list="chapter"] > .arrange-note')].map(row=>row.dataset.file),
   }
  })
  markArrangeDirty()
  renderArrange()
 },0)
}
function setupArrangeSortables(){
 destroyArrangeSortables()
 if(!arrange.loaded||!token)return
 const chapters=$('arrangeChapters')
 if(arrange.chapters.length){
  arrangeSortables.push(Sortable.create(chapters,{
   animation:160,
   handle:'.chapter-drag',
   draggable:'.arrange-chapter',
   ghostClass:'arrange-ghost',
   chosenClass:'arrange-chosen',
   onStart:pushArrangeHistory,
   onEnd:queueArrangeSync,
  }))
 }
 for(const list of $('arrangeMain').querySelectorAll('.arrange-notes[data-notes-list]')){
  arrangeSortables.push(Sortable.create(list,{
   animation:160,
   group:'arrange-notes',
   handle:'.note-drag',
   draggable:'.arrange-note:not(.invalid)',
   ghostClass:'arrange-ghost',
   chosenClass:'arrange-chosen',
   onStart:pushArrangeHistory,
   onEnd:queueArrangeSync,
  }))
 }
}
function renderArrange(){
 if(!token){
  destroyArrangeSortables()
  showArrangeNotice('连接 GitHub 后才能读取和保存学习手册目录。','connect','连接 GitHub')
  updateArrangeControls()
  return
 }
 if(arrange.loading){
  destroyArrangeSortables()
  showArrangeNotice('正在读取目录清单和笔记…')
  updateArrangeControls()
  return
 }
 if(arrange.error){
  destroyArrangeSortables()
  showArrangeNotice('读取失败：'+arrange.error,'retry','重试')
  updateArrangeControls()
  return
 }
 if(!arrange.loaded){
  destroyArrangeSortables()
  showArrangeNotice('目录还没有读取。','retry','读取目录')
  updateArrangeControls()
  return
 }
 $('arrangeNotice').hidden=true
 $('arrangeNotice').replaceChildren()
 $('arrangeWorkspace').hidden=false
 renderArrangeLists()
 updateArrangeControls()
}
function setMode(next,syncUrl=true){
 mode=next
 document.body.classList.toggle('arranging',next==='arrange')
 $('editorMain').hidden=next==='arrange'
 $('arrangeMain').hidden=next!=='arrange'
 $('modeSwitch').textContent=next==='arrange'?'返回写作':'编排'
 if(syncUrl){
  const params=new URLSearchParams(location.search)
  if(next==='arrange')params.set('view','arrange')
  else params.delete('view')
  const search=params.toString()
  history.replaceState(null,'',location.pathname+(search?'?'+search:'')+location.hash)
 }
 if(next==='arrange')renderArrange()
 else destroyArrangeSortables()
}
function toggleArrangement(){
 if(mode==='arrange'){
  if(arrange.saving)return
  if(arrange.dirty&&!confirm('目录编排还有未保存的修改，返回写作会丢掉这些修改。继续？'))return
  arrange.requestId++
  arrange.loading=false
  destroyArrangeSortables()
  arrange.loaded=false
  arrange.chapters=[]
  arrange.eligible=[]
  arrange.notesByFile=new Map()
  arrange.history=[]
  arrange.error=''
  arrange.status=''
  arrange.dirty=false
  setMode('write')
  return
 }
 setMode('arrange')
 loadArrange()
}
function onArrangeClick(event){
 const button=event.target.closest?.('button[data-action]')
 if(!button)return
 const action=button.dataset.action
 if(action==='connect'){auth();return}
 if(action==='retry'){loadArrange();return}
 if(arrange.loading||arrange.saving||!arrange.loaded)return
 if(action==='refresh'){refreshArrange();return}
 if(action==='undo'){undoArrange();return}
 if(action==='save'){saveArrange();return}
 if(action==='add-chapter'){addArrangeChapter();return}
 const chapterEl=button.closest('.arrange-chapter')
 const noteEl=button.closest('.arrange-note')
 if(action==='chapter-up'||action==='chapter-down'){
  if(!chapterEl)return
  const index=arrange.chapters.findIndex(chapter=>chapter.id===chapterEl.dataset.chapterId)
  const nextIndex=index+(action==='chapter-up'?-1:1)
  if(index<0||nextIndex<0||nextIndex>=arrange.chapters.length)return
  pushArrangeHistory()
  ;[arrange.chapters[index],arrange.chapters[nextIndex]]=[arrange.chapters[nextIndex],arrange.chapters[index]]
  markArrangeDirty()
  renderArrange()
  return
 }
 if(action==='chapter-delete'){
  if(!chapterEl)return
  if(!confirm('删除这个章节？章节里的笔记会回到「未编排」，不会被删除。'))return
  pushArrangeHistory()
  arrange.chapters=arrange.chapters.filter(chapter=>chapter.id!==chapterEl.dataset.chapterId)
  markArrangeDirty()
  renderArrange()
  return
 }
 if(!noteEl||!chapterEl)return
 const chapter=arrangeChapter(chapterEl.dataset.chapterId)
 if(!chapter)return
 const file=noteEl.dataset.file
 const index=chapter.notes.indexOf(file)
 if(index<0)return
 if(action==='note-remove'){
  pushArrangeHistory()
  chapter.notes.splice(index,1)
  markArrangeDirty()
  renderArrange()
  return
 }
 if(action==='note-up'||action==='note-down'){
  const nextIndex=index+(action==='note-up'?-1:1)
  if(nextIndex<0||nextIndex>=chapter.notes.length)return
  pushArrangeHistory()
  ;[chapter.notes[index],chapter.notes[nextIndex]]=[chapter.notes[nextIndex],chapter.notes[index]]
  markArrangeDirty()
  renderArrange()
 }
}
function onArrangeChange(event){
 const select=event.target.closest?.('select[data-role="move"]')
 if(!select||arrange.loading||arrange.saving||!arrange.loaded)return
 const noteEl=select.closest('.arrange-note')
 const file=noteEl?.dataset.file
 if(!file)return
 const targetId=select.value
 const targetChapter=targetId?arrangeChapter(targetId):null
 if(targetId&&!targetChapter){renderArrange();return}
 const chapterEl=select.closest('.arrange-chapter')
 if(chapterEl){
  const source=arrangeChapter(chapterEl.dataset.chapterId)
  if(!source||source.id===targetId)return
  const index=source.notes.indexOf(file)
  if(index<0)return
  pushArrangeHistory()
  source.notes.splice(index,1)
  if(targetChapter)targetChapter.notes.push(file)
 }else{
  if(!targetChapter||sourceContains(targetChapter,file))return
  pushArrangeHistory()
  targetChapter.notes.push(file)
 }
 markArrangeDirty()
 renderArrange()
}
function sourceContains(chapter,file){
 return chapter.notes.includes(file)
}
function onArrangeInput(event){
 const input=event.target.closest?.('.arrange-title')
 if(!input)return
 const chapter=arrangeChapter(input.dataset.chapterId)
 if(!chapter)return
 chapter.title=input.value
 const label=input.value.trim()||'未命名章节'
 for(const option of $('arrangeMain').querySelectorAll('select[data-role="move"] option')){
  if(option.value===chapter.id)option.textContent=label
 }
 markArrangeDirty()
}
$('modeSwitch').addEventListener('click',toggleArrangement)
$('arrangeMain').addEventListener('click',onArrangeClick)
$('arrangeMain').addEventListener('change',onArrangeChange)
$('arrangeMain').addEventListener('input',onArrangeInput)
window.addEventListener('beforeunload',event=>{
 if(mode==='arrange'&&arrange.dirty){event.preventDefault();event.returnValue=''}
})
let current
try{
 current=JSON.parse(localStorage.getItem(prefix+localStorage.getItem('bf.current')))
 if(!current){const old=JSON.parse(localStorage.getItem('bufault.writer.v1'));if(old&&safe(old.file))current={...old,id:id()}}
}catch{}
show(current)
setMode(startInArrange?'arrange':'write',false)
async function restoreConnection(){
 const saved=storedToken()
 if(!saved){if(mode==='arrange')renderArrange();else if(pendingEdit)auth();return}
 if(!/^github_pat_[a-zA-Z0-9_]+$/.test(saved)){storeToken('');if(mode==='arrange')renderArrange();return}
 $('auth').textContent='连接中…'
 try{await checkToken(saved)}
 catch(e){
  $('auth').textContent='连接 GitHub'
  if(e.status===401){storeToken('');status('本机保存的连接已失效，请重新连接')}
  else status('连接 GitHub 失败：'+e.message)
  if(mode==='arrange'){arrange.loading=false;arrange.error=e.message;renderArrange()}
  return
 }
 $('auth').textContent='已连接';status('已连接 GitHub（本机已记住）')
 try{ if(mode==='arrange')await loadArrange();else await openPendingEdit() }catch(e){status(e.message)}
}
restoreConnection()
