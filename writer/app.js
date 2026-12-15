import MarkdownIt from 'markdown-it'
import {load,dump,JSON_SCHEMA} from 'js-yaml'
const templates=/*TEMPLATES*/[]
const $=id=>document.getElementById(id), md=new MarkdownIt({html:false})
const fields=['title','kind','subject','tags','order','body'],repo='bufault.github.io',drafts='bufault-drafts'
const prefix='bf.note.2.',tokenKey='bf.pat.1',id=()=>Date.now()+'-'+Math.random().toString(36).slice(2,9)
let note,token='',busy=false
const status=s=>$('status').textContent=s
const storedToken=()=>{try{return localStorage.getItem(tokenKey)||''}catch{return ''}}
const storeToken=v=>{try{v?localStorage.setItem(tokenKey,v):localStorage.removeItem(tokenKey);return true}catch{return false}}
const encode=s=>btoa(Array.from(new TextEncoder().encode(s),n=>String.fromCharCode(n)).join(''))
const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s),c=>c.charCodeAt(0)))
const safe=s=>typeof s==='string'&&s.length<250&&!/[\\/\0]/.test(s)&&s.endsWith('.md')
const editFile=new URLSearchParams(location.search).get('edit')||''
let pendingEdit=editFile&&safe(editFile)?editFile:''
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
function show(n){
 note=n||{id:id()}
 note.file ||= 'note-'+note.id+'.md'
 if(!safe(note.file))throw Error('文件名无效')
 for(const f of fields)$(f).value=note[f]||''
 if($('kind').selectedIndex<0)$('kind').selectedIndex=0
 $('paper').classList.remove('preview');$('switch').textContent='预览'
 preview();save();$('box').close()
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
 const meta={...note.meta,title:note.title.trim(),date:note.meta?.date||new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' '),subject:note.subject.trim(),tags:note.tags.split(/[,，]/).map(t=>t.trim()).filter(Boolean)}
 if(!note.meta)meta.thumbnail='/images/hutao-m3m98y.png'
 if(note.kind!=='普通文章')meta.categories=[note.kind]
 else if(templates.length&&['知识点笔记','错题记录','阶段总结'].includes([meta.categories].flat()[0]))delete meta.categories
 if(note.order!=='')meta.order=Number(note.order);else delete meta.order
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
$('logout').onclick=()=>{token='';storeToken('');$('auth').textContent='连接 GitHub';$('box').close();status('已断开并清除本机令牌')}
$('login').onclick=run(async()=>{
 const value=$('pat').value.trim();$('pat').value=''
 if(!/^github_pat_[a-zA-Z0-9_]+$/.test(value))throw Error('请使用 GitHub 细粒度令牌')
 await checkToken(value)
 const remember=$('remember').checked,saved=remember?storeToken(value):(storeToken(''),true)
 $('auth').textContent='已连接';$('box').close();status(saved?(remember?'已连接 GitHub（本机已记住）':'已连接 GitHub'):'已连接 GitHub，但浏览器不允许记住令牌')
 await openPendingEdit()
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
 return {id:id(),file,sha,meta,title:meta.title,kind:['知识点笔记','错题记录','阶段总结'].includes(kind)?kind:'普通文章',tags:[meta.tags||[]].flat().join('，'),subject:meta.subject,order:String(meta.order??''),body:s.slice(s.indexOf(m[0])+m[0].length).replace(/^\r?\n/,'')}
}
async function openPublished(file){
 if(!token)return auth()
 if(!safe(file))throw Error('文件名无效')
 status('正在读取已发布文章…')
 const data=await api(repo,directory+encodeURIComponent(file)+'?ref=main')
 if(!data.content)throw Error('文件过大，请在 GitHub 编辑')
 show(parsePost(decode(data.content),file,data.sha))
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
   if(!cloud)return show(parsePost(raw,f.name,data.sha))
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
let current
try{
 current=JSON.parse(localStorage.getItem(prefix+localStorage.getItem('bf.current')))
 if(!current){const old=JSON.parse(localStorage.getItem('bufault.writer.v1'));if(old&&safe(old.file))current={...old,id:id()}}
}catch{}
show(current)
async function restoreConnection(){
 const saved=storedToken()
 if(!saved){if(pendingEdit)auth();return}
 if(!/^github_pat_[a-zA-Z0-9_]+$/.test(saved)){storeToken('');return}
 $('auth').textContent='连接中…'
 try{await checkToken(saved)}
 catch(e){
  $('auth').textContent='连接 GitHub'
  if(e.status===401){storeToken('');status('本机保存的连接已失效，请重新连接')}
  else status('连接 GitHub 失败：'+e.message)
  return
 }
 $('auth').textContent='已连接';status('已连接 GitHub（本机已记住）')
 try{await openPendingEdit()}catch(e){status(e.message)}
}
restoreConnection()
