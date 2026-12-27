import MarkdownIt from 'markdown-it'
import {markdownIt as noteFormat,colors as noteColors} from '../guide/note-format.cjs'
import {load,dump,JSON_SCHEMA} from 'js-yaml'
import Sortable from 'sortablejs'
import {convertDocument} from './document-import.js'
import {normalizeScheme,formatChapterNumbers,bareNumber,titleNumber} from '../guide/chapter-numbering.cjs'
const embedded=window.parent!==window&&new URLSearchParams(location.search).has('embedded')
const notifyDesk=(kind,file)=>{if(embedded)parent.postMessage({kind,file},location.origin)}
if(embedded)document.body.classList.add('embedded','compact')
else if(location.pathname==='/write/'&&window.top===window){
 const destination=new URL('/docs/',location.origin)
 for(const [key,value] of new URLSearchParams(location.search))if(['edit','view','delete'].includes(key))destination.searchParams.set(key,value)
 destination.searchParams.set('panel','write')
 location.replace(destination)
}
const templates=/*TEMPLATES*/[]
const $=id=>document.getElementById(id), md=new MarkdownIt({html:false}).use(noteFormat)
const fields=['title','kind','tags','body'],repo='bufault.github.io',drafts='bufault-drafts',outlinePath='/contents/source/_data/docs-outline.yml',groupOrder=['知识点笔记','错题记录','阶段总结']
const prefix='bf.note.2.',tokenKey='bf.pat.1',id=()=>Date.now()+'-'+Math.random().toString(36).slice(2,9)
let note,token='',busy=false,mode='write',arrangeSortables=[],arrangeSyncTimer=0
const arrangeOpen=new Set()
let arrangeFoldInitialized=false,arrangeRevealId='',arrangeFoldAnimations=[],arrangeFoldTransient=new Map()
const arrange={loaded:false,loading:false,saving:false,error:'',status:'',scheme:'mixed',document:{},chapters:[],notesByFile:new Map(),eligible:[],outlineSha:'',baseline:'[]',dirty:false,history:[],requestId:0,focusChapterId:''}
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
let pendingEdit=editFile&&safe(editFile)?editFile:'',pendingDelete=query.get('delete')==='1'
if(startInArrange)pendingEdit=''
let previewTimer,shelfTimer,tab='all'
function delayPreview(){
 clearTimeout(previewTimer)
 previewTimer=setTimeout(preview,120)
}
function notePresentation(){
 const knowledge=$('kind').value==='知识点笔记'
 document.body.classList.toggle('quick-knowledge',knowledge)
 $('noteHint').hidden=!knowledge
 $('inlineCode').hidden=!knowledge
 $('bulletList').hidden=!knowledge
 $('highlight').hidden=$('kind').value==='普通文章'
 $('textColor').hidden=$('kind').value==='普通文章'
 $('title').placeholder=knowledge?'知识点名称，例如：charAt()':'给内容起个标题'
 $('body').placeholder=knowledge?'直接记要点、代码、易错点…不用写成完整文章。也可以粘贴截图。':'开始写 Markdown，也可以粘贴截图…'
 $('tpl').textContent=knowledge?'要点模板':'模板'
}
function preview(){
 clearTimeout(previewTimer)
 const title=document.createElement('h1')
 title.textContent=$('title').value||'未命名笔记'
 $('view').innerHTML=((note?.importLocal||note?.importedDocument)?localImportMd:md).render($('body').value)
 $('view').prepend(title)
 for(const img of $('view').querySelectorAll('img')){
  const url=img.getAttribute('src')
  if(assetURLs.has(url))img.src=assetURLs.get(url)
 }
 $('view').querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'})
}
let baseline='',failed=false,autoTimer,previousRaw=null
const signature=()=>JSON.stringify(fields.map(f=>$(f).value))
function save(force=false){
 const now=signature(),changed=now!==baseline
 if(!changed&&!force&&!failed)return true
 for(const f of fields)note[f]=$(f).value
 if(changed){note.modified=Date.now();note.pending=true}
 if(note.pending&&!note.conflicted&&!note.importLocal&&$('auto').checked&&note.title?.trim())note.queued=true
 else delete note.queued
 try{
  const prior=localStorage.getItem(prefix+note.id),conflict=prior!==previousRaw
  if(conflict){
   note.id=id()
   delete note.cloudName;delete note.cloudSha;delete note.queued
   note.pending=true;note.conflicted=true
   status('其他标签页修改了这篇笔记，已另存副本')
  }
  const raw=JSON.stringify(note)
  localStorage.setItem(prefix+note.id,raw)
  previousRaw=raw
  localStorage.setItem('bf.current',note.id)
  baseline=now;failed=false
  if(!conflict)
   status((note.conflicted?'版本需核对 · ':'')+'已存本机 · '+note.body.length+' 字符'+(note.pending&&note.cloudName?' · 待同步':''))
  if(changed){
   if(prior&&!conflict)snapshot(prior)
   queueBackup()
  }
  return true
 }catch{failed=true;status('本机保存失败，请复制全文或清理回收站后重试');return false}
}
function show(n,options={}){
 if(note&&failed&&!save())throw Error('有未保存内容，请先复制全文或释放空间')
 clearTimeout(autoTimer)
 note=n||{id:id(),kind:'知识点笔记'}
 if(!n)try{localStorage.removeItem('bf.current')}catch{}
 note.file ||= 'note-'+note.id+'.md'
 if(!safe(note.file))throw Error('文件名无效')
 for(const f of fields)$(f).value=note[f]||''
 if($('kind').selectedIndex<0)$('kind').value='普通文章'
 notePresentation()
 baseline=signature()
 previousRaw=null
 try{
  previousRaw=localStorage.getItem(prefix+note.id)
  if(previousRaw&&options.persist!==false)localStorage.setItem('bf.current',note.id)
  const pos=JSON.parse(localStorage.getItem('bf.cursor.'+note.id))
  if(pos){$('body').setSelectionRange(pos.at,pos.at);$('body').scrollTop=pos.top}
 }catch{}
 $('paper').classList.remove('preview');$('switch').textContent='预览'
 preview();$('box').close()
 const opened=note
 Promise.all(assets().map(url=>resolveAsset(url))).then(()=>{if(note===opened&&assets().length)preview()}).catch(()=>status('图片缓存无法读取'))
 status(options.persist===false?'已发布 · 修改后保存到本机':previousRaw?'本机草稿':'开始输入后自动保存')
 if(options.import)save(true)
 if(note.conflicted)status('有版本冲突 · 自动备份已暂停，点存到私有仓库另存')
 renderShelf()
 queueBackup()
}
function cursor(){
 if(!note||!previousRaw)return
 try{localStorage.setItem('bf.cursor.'+note.id,JSON.stringify({at:$('body').selectionStart,top:$('body').scrollTop}))}catch{}
}
for(const event of ['keyup','click','blur','scroll'])$('body').addEventListener(event,cursor)

let importSession=0,importRead=0,importData=null,importChapters=[]
const importPreviewMd=new MarkdownIt({html:false}).use(noteFormat)
const localImportMd=new MarkdownIt({html:false}).use(noteFormat)
const imagePlaceholder=(tokens,i)=>'<span class="import-image-placeholder">图片链接已保留 · '+esc(tokens[i].content||tokens[i].attrGet('alt')||'插图')+'</span>'
importPreviewMd.renderer.rules.image=imagePlaceholder
importPreviewMd.renderer.rules.link_open=()=>'<span class="import-link-placeholder">'
importPreviewMd.renderer.rules.link_close=()=>'</span>'
const localImageRule=localImportMd.renderer.rules.image
localImportMd.renderer.rules.image=(tokens,i,options,env,self)=>{
 const src=tokens[i].attrGet('src')||''
 return /^\/images\/notes\/[a-f0-9]{64}\.webp$/.test(src)?(localImageRule?localImageRule(tokens,i,options,env,self):self.renderToken(tokens,i,options)):imagePlaceholder(tokens,i)
}
const importStatus=(text,error=false)=>{$('importStatus').textContent=text;$('importStatus').classList.toggle('error',error)}
function fillImportChapters(chapters){
 const selected=$('importChapter').value
 importChapters=chapters.filter(c=>c.id&&c.title)
 $('importChapter').replaceChildren(new Option('稍后发布时选择',''),...importChapters.map(c=>new Option(c.title,c.id)),new Option('＋ 新建章节（发布时）','__new__'))
 if(Array.from($('importChapter').options).some(o=>o.value===selected))$('importChapter').value=selected
 syncImportChapter()
}
function syncImportChapter(){
 const custom=$('importChapter').value==='__new__'
 $('importNewChapter').hidden=$('importNewLabel').hidden=!custom
}
async function openDocumentImport(){
 if(busy||$('box').open||$('chapterNumberDialog').open||$('chapterMoveDialog').open||$('placeDialog').open)return status('请先完成当前操作，再导入文档')
 const session=++importSession;importRead++;importData=null
 $('importFile').value='';$('importTitle').value='';$('importMarkdown').value='';$('importNewChapter').value='';$('importKind').value='知识点笔记'
 $('importResult').hidden=true;$('importChapter').value='';importStatus('请选择文件。转换过程不会上传原文。');
 let chapters=[]
 if(embedded)try{chapters=[...parent.document.querySelectorAll('.toc-chapter[data-sec][data-path]')].map(el=>({id:el.dataset.sec,title:el.dataset.path}))}catch{}
 fillImportChapters(chapters);$('importChapter').value='';syncImportChapter();
 $('importDialog').showModal()
 if(token)try{const outline=await readArrangeOutline();if(session===importSession&&$('importDialog').open)fillImportChapters(outline.chapters)}catch{}
}
function renderImportPreview(){
 if(!importData)return
 $('importRendered').innerHTML=importPreviewMd.render($('importMarkdown').value)
}
async function readImportFile(file){
 if(!file||!$('importDialog').open)return
 const session=importSession,read=++importRead;importData=null;$('importResult').hidden=true;
 const valid=()=>session===importSession&&read===importRead&&$('importDialog').open
 try{
  const result=await convertDocument(file,text=>{if(valid())importStatus(text)})
  if(!valid())return
  importData=result;$('importTitle').value=result.title;$('importMarkdown').value=result.body;
  $('importRendered').hidden=false;$('importMarkdown').hidden=true;$('importToggle').textContent='编辑 Markdown';$('importToggle').setAttribute('aria-pressed','false')
  $('importResult').hidden=false;renderImportPreview()
  const labels={docx:'Word',pdf:'PDF',markdown:'Markdown',txt:'TXT'}
  importStatus('已识别 '+labels[result.format]+' · '+result.lines+' 行 · '+Math.ceil(result.byteLength/1024)+' KB。'+(result.warnings.length?' '+result.warnings.join(' '):'')+' 图片链接原样保留；导入预览不加载外链图片。')
 }catch(e){if(valid())importStatus('导入失败：'+(e.message||'文件无法读取')+'。原草稿未更改。',true)}
}
function saveImported(preparePublish=false){
 if(!importData)return
 const title=$('importTitle').value.trim(),body=$('importMarkdown').value
 if(!title||!body.trim())return importStatus('请填写标题和正文。',true)
 if(title.length>4096)return importStatus('标题过长，请缩短标题；正文不会截断。',true)
 if(new TextEncoder().encode(body).length>900000)return importStatus('正文超过单篇笔记上限，请拆分后再导入；不会截断。',true)
 const selection=$('importChapter').value,custom=$('importNewChapter').value.trim()
 if(selection==='__new__'&&!custom)return importStatus('请输入新章节名称。',true)
 if(!save())return importStatus('当前草稿尚未保存成功，请先处理后重试。',true)
 const newId=id(),created={id:newId,file:'note-'+newId+'.md',title,kind:$('importKind').value,tags:'',body,modified:Date.now(),pending:true,importLocal:true,importedDocument:true,origin:'文档导入'}
 if(selection==='__new__')created.importTargetTitle=custom
 else if(selection)created.importTargetId=selection
 try{
  if(localStorage.getItem(prefix+created.id))throw Error('本机笔记 ID 冲突，请重试')
  localStorage.setItem(prefix+created.id,JSON.stringify(created))
 }catch(e){return importStatus('本机空间不足或无法保存。当前草稿和导入预览均保留，清理空间后再试。',true)}
 $('importDialog').close();if(mode==='arrange')setMode('write')
 show(created);status('已导入为独立本机笔记 · 未上传 · 可继续编辑后公开发布或存私库')
 if(preparePublish)$('publish').click()
}
$('importDocument').onclick=openDocumentImport
$('importClose').onclick=()=>$('importDialog').close()
$('importDialog').addEventListener('close',()=>{importSession++;importRead++;importData=null;$('importRendered').replaceChildren();$('importMarkdown').value=''})
$('importFile').addEventListener('change',()=>{const f=$('importFile').files[0];$('importFile').value='';readImportFile(f)})
$('importChapter').addEventListener('change',syncImportChapter)
$('importToggle').onclick=()=>{
 const edit=$('importMarkdown').hidden
 $('importMarkdown').hidden=!edit;$('importRendered').hidden=edit
 $('importToggle').textContent=edit?'查看预览':'编辑 Markdown';$('importToggle').setAttribute('aria-pressed',String(edit))
 if(!edit)renderImportPreview()
}
$('importSave').onclick=()=>saveImported(false)
$('importPublish').onclick=()=>saveImported(true)
const importDrop=$('importDrop')
for(const event of ['dragenter','dragover'])importDrop.addEventListener(event,e=>{e.preventDefault();importDrop.classList.add('dragging')})
importDrop.addEventListener('dragleave',e=>{if(!importDrop.contains(e.relatedTarget))importDrop.classList.remove('dragging')})
importDrop.addEventListener('drop',e=>{e.preventDefault();importDrop.classList.remove('dragging');const files=e.dataTransfer.files;if(files.length!==1)return importStatus('请一次导入一个文档。',true);readImportFile(files[0])})

function modal(section,name){
 for(const s of ['settings','library','fallback','release'])$(s).hidden=s!==section
 $('caption').textContent=name;$('msg').textContent=''
 if(!$('box').open)$('box').showModal()
}
function auth(){$('remember').checked=!!storedToken();modal('settings','连接 GitHub')}
function run(fn){return async()=>{
 if(busy){status('正在处理上一个操作，请稍后重试');return}
 busy=true
 $('editorMain').inert=true;$('paper').inert=true;document.querySelector('.meta').inert=true
 try{await fn()}catch(e){if($('box').open)$('msg').textContent=e.message;else status(e.message)}
 finally{busy=false;$('editorMain').inert=false;$('paper').inert=false;document.querySelector('.meta').inert=false}
}}
async function api(project,path='',data,method){
 const r=await fetch('https://api.github.com/repos/bufault/'+project+path,{method:method||(data?'PUT':'GET'),cache:'no-store',signal:AbortSignal.timeout?.(30000),redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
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
 const meta={...note.meta,title:(note.title||'').trim(),date:note.meta?.date||new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' '),tags:(note.tags||'').split(/[,，]/).map(t=>t.trim()).filter(Boolean)}
 if(!note.meta)meta.thumbnail='/images/hutao-m3m98y.png'
 if(note.kind!=='普通文章')meta.categories=[note.kind]
 else if(templates.length&&['知识点笔记','错题记录','阶段总结'].includes([meta.categories].flat()[0]))delete meta.categories
 return '---\n'+dump(meta,{lineWidth:-1,noRefs:true})+'---\n\n'+(note.body||'')
}
function insert(a,b=''){
 const t=$('body'),start=t.selectionStart,s=t.value.slice(start,t.selectionEnd)
 t.setRangeText(a+s+b,start,t.selectionEnd,'end')
 t.setSelectionRange(start+a.length,start+a.length+s.length)
 t.focus();save();preview();scheduleShelf()
}
function applyNoteMark(kind){
 const t=$('body'),value=t.value
 let start=t.selectionStart,end=t.selectionEnd,text=value.slice(start,end)
 if(text.includes('\n')){status('请选中一行内的文字进行标记');return}
 const formats=[{kind:'highlight',open:'==',close:'=='},...noteColors.map(c=>({kind:c,open:':'+c+'[',close:']'}))]
 const current=formats.find(f=>start>=f.open.length&&value.slice(start-f.open.length,start)===f.open&&value.slice(end,end+f.close.length)===f.close)
 const next=formats.find(f=>f.kind===kind)
 if(current){start-=current.open.length;end+=current.close.length}
 if(kind==='clear'||current?.kind===kind&&kind==='highlight'){
  if(!current){status('先选中带颜色或高亮的文字');return}
  text=text.replace(current.kind==='highlight'?/\\([=\\])/g:/\\([\]\\])/g,'$1')
  t.setRangeText(text,start,end,'end')
  t.setSelectionRange(start,start+text.length)
 }else if(next){
  if(current)text=text.replace(current.kind==='highlight'?/\\([=\\])/g:/\\([\]\\])/g,'$1')
  const lead=text.match(/^\s*/)[0],tail=text.trim()?text.match(/\s*$/)[0]:''
  const core=text.slice(lead.length,text.length-tail.length)
  const escaped=core.replace(kind==='highlight'?/[=\\]/g:/[\]\\]/g,'\\$&')
  const insertion=lead+next.open+escaped+next.close+tail
  t.setRangeText(insertion,start,end,'end')
  t.setSelectionRange(start+lead.length+next.open.length,start+lead.length+next.open.length+escaped.length)
 }
 t.focus();save();preview();scheduleShelf()
}
$('highlight').onclick=()=>applyNoteMark('highlight')
$('textColor').onchange=()=>{const kind=$('textColor').value;$('textColor').value='';if(kind)applyNoteMark(kind)}
for(const f of fields)$(f).oninput=()=>{if(f==='kind')notePresentation();save();delayPreview();scheduleShelf()}
$('tpl').onclick=()=>{const v=templates[$('kind').selectedIndex];if(!v)return status('普通文章无模板');const t=$('body');t.setSelectionRange(t.value.length,t.value.length);insert((t.value?'\n\n':'')+v+'\n\n')}
$('heading').onclick=()=>insert('\n## ')
$('bold').onclick=()=>insert('**','**')
$('inlineCode').onclick=()=>insert(String.fromCharCode(96),String.fromCharCode(96))
$('bulletList').onclick=()=>{const t=$('body'),at=t.selectionStart;insert(at&&t.value[at-1]!=='\n'?'\n- ':'- ')}
$('code').onclick=()=>insert('\n~~~'+$('lang').value+'\n','\n~~~\n')
$('italic').onclick=()=>insert('*','*')
$('table').onclick=()=>insert('\n| 项目 | 说明 |\n| --- | --- |\n| 内容 | 示例 |\n')
$('switch').onclick=()=>{preview();const reading=$('paper').classList.toggle('preview');$('switch').textContent=reading?'编辑':'预览';enterWriterView(reading?$('paper').querySelector('article'):$('body'));}
$('picture').onclick=()=>$('pick').click()
const assetURLs=new Map()
const assetPattern=/\/images\/notes\/[a-f0-9]{64}\.webp/g
const assets=()=>[...new Set((note.body||'').match(assetPattern)||[])]
async function cacheAsset(url,data){
 const cache=await caches.open('bf.attachments.v1')
 await cache.put(url,new Response(data))
 assetURLs.set(url,data)
}
async function resolveAsset(url,remote=false){
 if(assetURLs.has(url))return assetURLs.get(url)
 const hit=await (await caches.open('bf.attachments.v1')).match(url)
 if(hit){const data=await hit.text();assetURLs.set(url,data);return data}
 if(remote){
  const item=await api(drafts,'/contents'+url+'?ref=main')
  if(!item.content)throw Error('私有图片无法读取')
  const data='data:image/webp;base64,'+item.content.replace(/\s/g,'')
  await cacheAsset(url,data)
  return data
 }
}
async function image(file){
 if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type))return status('请选择 PNG、JPEG 或 WebP')
 const current=note
 try{
  const bmp=await createImageBitmap(file),canvas=document.createElement('canvas')
  let scale=Math.min(1,1920/Math.max(bmp.width,bmp.height)),data
  do{
   canvas.width=Math.max(1,Math.round(bmp.width*scale))
   canvas.height=Math.max(1,Math.round(bmp.height*scale))
   canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height)
   data=canvas.toDataURL('image/webp',0.88);scale*=0.8
  }while(data.length>920000)
  bmp.close()
  if(!data.startsWith('data:image/webp;'))throw Error('请使用支持 WebP 的浏览器')
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))
  const url='/images/notes/'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')+'.webp'
  await cacheAsset(url,data)
  if(note===current&&!busy)insert('\n![插图]('+url+')\n')
  else status('笔记已切换，请重新插入图片')
 }catch(e){status('插图失败，请保留原图 · '+e.message)}
}
$('pick').onchange=()=>{image($('pick').files[0]);$('pick').value=''}
$('body').onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();image(e.clipboardData.files[0])}}
$('close').onclick=()=>$('box').close()
$('box').onclose=()=>{$('pat').value=''}
$('auth').onclick=auth
$('logout').onclick=()=>{
 if(arrange.dirty&&!confirm('目录编排还有未保存的修改，断开连接会丢掉这些修改。继续？'))return
 token='';storeToken('');$('auth').textContent='连接 GitHub';$('box').close();status('已断开并清除本机令牌')
 {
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
  arrangeOpen.clear();arrangeFoldInitialized=false;arrangeRevealId=''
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
 else {await openPendingEdit();queueBackup();refreshDraft()}
})
$('new').onclick=run(()=>{if(save())show()})
$('copy').onclick=run(async()=>{
 let s=front()
 for(const url of assets()){
  const data=await resolveAsset(url)
  if(data)s=s.replaceAll(url,data)
 }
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
const snapshots=new Map()
async function snapshot(raw){
 try{
  const n=JSON.parse(raw)
  if(Date.now()-(snapshots.get(n.id)||0)<60000)return
  snapshots.set(n.id,Date.now())
  const cache=await caches.open('bf.history.v1'),path='/versions/'+encodeURIComponent(n.id)+'/'
  await cache.put(path+Date.now(),new Response(raw))
  const keys=(await cache.keys()).filter(k=>new URL(k.url).pathname.startsWith(path))
  for(const key of keys.slice(0,-10))await cache.delete(key)
 }catch{}
}
$('versions').onclick=run(async()=>{
 $('find').hidden=true;$('list').replaceChildren()
 const cache=await caches.open('bf.history.v1'),path='/versions/'+encodeURIComponent(note.id)+'/'
 $('msg').textContent='当前笔记暂无历史版本'
 for(const key of (await cache.keys()).reverse()){
  if(!new URL(key.url).pathname.startsWith(path))continue
  const n=await (await cache.match(key)).json()
  $('msg').textContent='当前笔记 · 选择版本将另存为本机副本'
  row(new Date(n.modified).toLocaleString()+' · '+n.title+' · '+n.body.length+' 字',()=>{
   show({id:id(),title:n.title+'（恢复）',body:n.body,kind:n.kind,tags:n.tags,modified:Date.now()},{import:true})
  })
 }
})
function scheduleShelf(){
 clearTimeout(shelfTimer)
 shelfTimer=setTimeout(renderShelf,320)
}
function renderShelf(){
 const host=$('shelfList'),q=$('lookup').value.trim().toLowerCase(),fragment=document.createDocumentFragment()
 if(tab==='outline'){
  let fence='',offset=0
  for(const line of $('body').value.split('\n')){
   const start=offset
   offset+=line.length+1
   const mark=line.trimStart().match(/^(~{3,}|\x60{3,})/)
   if(mark){if(!fence)fence=mark[1];else if(mark[1].startsWith(fence))fence='';continue}
   const match=!fence&&line.match(/^(#{1,6})\s+(.+)/)
   if(!match||!match[2].toLowerCase().includes(q))continue
   const button=document.createElement('button')
   button.textContent=match[1]+' '+match[2]
   button.onclick=()=>{
    const el=$('body')
    el.focus();el.setSelectionRange(start,start+line.length)
    const mirror=el.cloneNode()
    mirror.removeAttribute('id');mirror.className='measure-text'
    mirror.cols=el.cols
    mirror.value=el.value.slice(0,start)
    const attrs=['width','font','lineHeight','padding','border','whiteSpace','overflowWrap','boxSizing']
    const style=getComputedStyle(el)
    for(const attr of attrs)mirror.style[attr]=style[attr]
    document.body.append(mirror)
    el.scrollTop=Math.max(0,mirror.scrollHeight-80)
    mirror.remove()
   }
   fragment.append(button)
  }
 }else{
  let items=[]
  try{items=entries()}catch{}
  for(const n of items){
   if(n.deleted||(tab==='pending'&&!n.pending))continue
   if(q&&![n.title,n.body,n.tags].join(' ').toLowerCase().includes(q))continue
   const b=document.createElement('button'),small=document.createElement('small')
   b.textContent=n.title||'未命名笔记'
   small.textContent=(n.kind||'普通文章')+' · '+(n.conflicted?'需核对':n.pending?(n.queued?'待备份':'仅本机'):n.cloudSha?'已同步':'本机')
   b.append(small)
   if(n.id===note.id)b.setAttribute('aria-current','true')
   b.onclick=run(()=>{
    const latest=JSON.parse(storedNote(n.id))
    if(!latest||latest.deleted){renderShelf();return}
    show(latest)
   })
   fragment.append(b)
  }
 }
 if(!fragment.childNodes.length){
  const p=document.createElement('p')
  p.textContent=q?'没有匹配的内容':tab==='outline'?'用「标题」插入小节后，可在这里跳转。':tab==='pending'?'没有待同步的修改':'新建笔记，输入后会自动保存在本机。'
  fragment.append(p)
 }
 host.replaceChildren(fragment)
}
$('lookup').oninput=renderShelf
$('filters').onclick=e=>{
 if(!e.target.dataset.tab)return
 tab=e.target.dataset.tab
 for(const b of $('filters').children)b.setAttribute('aria-pressed',String(e.target===b))
 $('lookup').value='';renderShelf()
}
$('manage').onclick=()=>$('files').click()
$('collapse').onclick=()=>{document.body.classList.add('compact');window.bfReveal?.($('editorMain'),{distance:7,duration:360});}
$('expand').onclick=()=>{document.body.classList.remove('compact');renderShelf();window.bfReveal?.($('shelf'),{distance:-9,duration:360});}
$('focusMode').onclick=()=>{
 const active=document.body.classList.toggle('focused')
 $('paper').classList.remove('preview');$('switch').textContent='预览'
 $('focusMode').textContent=active?'退出专注':'专注'
 $('focusMode').setAttribute('aria-pressed',String(active))
 $('body').focus({preventScroll:true})
 window.bfReveal?.($('editorMain'),{axis:'y',distance:6,duration:380});
}
window.addEventListener('storage',e=>{if(e.key?.startsWith(prefix))scheduleShelf()})
document.addEventListener('keydown',e=>{
 if(mode!=='write'||$('box').open||e.isComposing)return
 if(e.key==='Escape'&&document.body.classList.contains('focused'))$('focusMode').click()
 if(!(e.ctrlKey||e.metaKey)||e.altKey)return
 if(e.key.toLowerCase()==='s'){
  e.preventDefault()
  if(save()&&previousRaw)status('已保存在本机'+(note.pending?' · 尚未同步':''))
 }
 if(document.activeElement===$('body')&&['b','i'].includes(e.key.toLowerCase())){
  e.preventDefault();$(e.key.toLowerCase()==='b'?'bold':'italic').click()
 }
})
$('download').onclick=run(async()=>{
 let raw=front()
 const missing=[]
 for(const url of assets()){
  let data=await resolveAsset(url).catch(()=>null)
  if(!data){
   try{
    const response=await fetch(url)
    if(!response.ok)throw Error()
    const file=await response.blob()
    if(file.type!=='image/webp')throw Error()
    data=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(file)})
   }catch{missing.push(url)}
  }
  if(data)raw=raw.replaceAll(url,data)
 }
 if(missing.length&&!confirm('有 '+missing.length+' 张插图暂时无法下载，仍要导出带原路径的 Markdown 吗？'))return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([raw],{type:'text/markdown;charset=utf-8'}))
 a.download=(note.title||'未命名笔记').replace(/[\\/:*?"<>|]/g,'-').slice(0,80)+'.md'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 status(missing.length?'已导出，部分插图仅保留路径':'已生成 Markdown 文件')
})
function recent(){
 const host=$('recentList')
 host.replaceChildren()
 for(const n of entries().filter(n=>!n.deleted).slice(0,8)){
  const b=document.createElement('button')
  b.textContent=n.title||'未命名笔记'
  b.onclick=run(()=>{const raw=storedNote(n.id);if(raw&&!JSON.parse(raw).deleted)show(JSON.parse(raw));$('recent').open=false})
  host.append(b)
 }
 if(!host.children.length)host.textContent='还没有本机草稿'
}
$('recent').ontoggle=()=>{if($('recent').open)recent()}
function entries(){
 return Object.keys(localStorage).filter(k=>k.startsWith(prefix))
 .map(k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}})
 .filter(n=>n&&n.id&&safe(n.file)).sort((a,b)=>b.modified-a.modified)
}
function delLocal(n){
 if(n.id===note.id&&failed)throw Error('当前草稿尚未保存')
 const key=prefix+n.id
 if(localStorage.getItem(key)!==JSON.stringify(n))throw Error('草稿已变化，请重新打开笔记库')
 if(n.deleted){
  if(!confirm('永久删除本机副本《'+(n.title||'未命名笔记')+'》？'))return
  localStorage.removeItem(key);localStorage.removeItem('bf.cursor.'+n.id)
  caches.open('bf.history.v1').then(async cache=>{
   for(const k of await cache.keys())if(new URL(k.url).pathname.startsWith('/versions/'+encodeURIComponent(n.id)+'/'))await cache.delete(k)
  }).catch(()=>{})
 }else{
  localStorage.setItem(key,JSON.stringify({...n,deleted:true}))
  if(localStorage.getItem('bf.current')===n.id)localStorage.removeItem('bf.current')
  if(note.id===n.id){show();modal('library','笔记库')}
 }
 local(!!n.deleted);renderShelf();status(n.deleted?'已永久删除本机副本':'已移入本机回收站，可恢复')
}
let trash=false
function local(bin=false){
 trash=bin
 $('find').hidden=false
 $('list').replaceChildren();$('msg').textContent=''
 const q=$('find').value.toLowerCase().trim()
 entries().filter(n=>!!n.deleted===bin&&[n.title,n.tags,n.body].join(' ').toLowerCase().includes(q))
 .forEach(n=>row((bin?'恢复 · '+(n.origin?n.origin+' · ':''):'')+(n.title||'未命名笔记')+' · '+new Date(n.modified).toLocaleString()+(n.conflicted?' · 版本需核对':n.pending?' · 仅本机更改':''),()=>{
  if(bin){
   delete n.deleted;delete n.queued
   localStorage.setItem(prefix+n.id,JSON.stringify(n));local();renderShelf();return
  }
  show(n)
 },()=>delLocal(n)))
 if(!$('list').children.length)$('msg').textContent=q?'没有匹配的笔记':bin?'回收站为空':'还没有本机草稿'
}
$('files').onclick=run(()=>{modal('library','笔记库');$('find').value='';local()})
$('local').onclick=run(()=>local())
$('trash').onclick=run(()=>local(true))
$('find').oninput=()=>local(trash)
const directory='/contents/source/_posts/'
function showPublished(post){
 const localCopy=entries().find(n=>!n.deleted&&n.file===post.file&&fields.some(f=>n[f]!==post[f]))
 if(localCopy&&confirm('本机有内容不同的草稿《'+localCopy.title+'》。继续编辑本机版本？取消则查看已发布原文。'))return show(localCopy)
 show(post,{persist:false})
}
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
 const post=parsePost(decode(data.content),file,data.sha)
 showPublished(post)
 status('正在编辑已发布笔记')
 return post
}
async function openPendingEdit(){
 if(!pendingEdit)return
 const file=pendingEdit
 const post=await openPublished(file)
 const removing=pendingDelete;pendingEdit='';pendingDelete=false
 if(removing&&post)await deletePost({name:post.file,sha:post.sha,label:post.title},{reloadLibrary:false})
 if(!embedded)history.replaceState(null,'',location.pathname)
}
async function remoteCopy(f,cloud,ref='main'){
 const path=(cloud?'/contents/':directory)+encodeURIComponent(f.name)+'?ref='+encodeURIComponent(ref)
 const data=await api(cloud?drafts:repo,path)
 if(!data.content||data.sha!==f.sha)throw Error('文件已更新或无法读取，请刷新列表')
 const raw=decode(data.content)
 const item=cloud?JSON.parse(raw):parsePost(raw,f.name,data.sha)
 if(!safe(item.file)||typeof item.body!=='string')throw Error('文件格式无法识别')
 return item
}
async function archiveBeforeDelete(f,cloud,ref='main'){
 const item=await remoteCopy(f,cloud,ref)
 if(cloud)for(const url of new Set(item.body.match(assetPattern)||[]))await resolveAsset(url,true)
 const copy={...item,id:id(),deleted:true,modified:Date.now(),origin:cloud?'私有草稿':'已发布文章',pending:false}
 for(const key of ['queued','cloudName','cloudSha'])delete copy[key]
 if(!cloud)delete copy.sha
 try{localStorage.setItem(prefix+copy.id,JSON.stringify(copy))}
 catch{throw Error('无法创建本机恢复副本，已取消删除')}
}
async function deleteDraft(f){
 if(!confirm('删除私有草稿 '+(f.label||f.name)+'？删除前会在本机回收站保留一份副本。'))return
 if(!token)return auth()
 await privateRepo()
 await archiveBeforeDelete(f,true)
 await api(drafts,'/contents/'+encodeURIComponent(f.name),{message:'Delete private draft',branch:'main',sha:f.sha},'DELETE')
 if(note.cloudName===f.name){delete note.cloudName;delete note.cloudSha;note.pending=false;clearTimeout(autoTimer);save(true)}
 status('已删除私有草稿 · '+f.name)
 await loadLibrary(true)
}
async function deletePost(f,{reloadLibrary=true}={}){
 if(!token){auth();return false}
 if(!safe(f.name)||!f.sha)throw Error('请刷新后确认要删除的笔记版本')
 if(arrange.dirty)throw Error('请先保存或撤销尚未保存的目录编排，再删除笔记。')
 if(!confirm('删除公开笔记《'+(f.label||f.name)+'》？\n会从网站和所有章节引用中移除，原文及本机同名草稿放入回收站。私有仓库草稿和共享图片保留。'))return false
 const base=await api(repo,'/commits/main')
 const outline=await readArrangeOutline(base.sha)
 await archiveBeforeDelete(f,false,base.sha)
 const chapters=outline.chapters.map(c=>({...c,notes:c.notes.filter(file=>file!==f.name)}))
 const tree=[{path:'source/_posts/'+f.name,mode:'100644',type:'blob',sha:null}]
 if(outline.chapters.some(c=>c.notes.includes(f.name))){
  tree.push({path:'source/_data/docs-outline.yml',mode:'100644',type:'blob',content:dump({...outline.document,chapters},{lineWidth:-1,noRefs:true})})
 }
 const next=await api(repo,'/git/trees',{base_tree:base.commit.tree.sha,tree},'POST')
 const commit=await api(repo,'/git/commits',{message:'Delete note '+f.name,tree:next.sha,parents:[base.sha]},'POST')
 await api(repo,'/git/refs/heads/main',{sha:commit.sha,force:false},'PATCH')
 let localWarning=false
 for(const copy of entries().filter(n=>!n.deleted&&n.file===f.name)){
  try{
   const raw=storedNote(copy.id)
   if(raw!==JSON.stringify(copy)){localWarning=true;continue}
   const saved={...copy,deleted:true,origin:'已删除笔记',modified:Date.now()}
   delete saved.queued;delete saved.sha
   localStorage.setItem(prefix+copy.id,JSON.stringify(saved))
   if(localStorage.getItem('bf.current')===copy.id)localStorage.removeItem('bf.current')
  }catch{localWarning=true}
 }
 if(note.file===f.name){clearTimeout(autoTimer);show()}
 arrange.loaded=false;arrangeListsReady=false
 if(mode==='arrange')await loadArrange()
 else if(reloadLibrary&&$('box').open)await loadLibrary(false)
 renderShelf()
 const message=localWarning?'网站笔记已删除，部分本机草稿仍保留，请在笔记库核对':'已删除笔记及全部章节引用 · 等待 GitHub 部署'
 status(message)
 if(mode==='arrange'){arrange.status=message;updateArrangeControls()}
 notifyDesk('deleted',f.name)
 return true
}
$('deleteCurrent').onclick=run(async()=>{
 if(failed&&!save())throw Error('当前笔记尚未保存')
 if(note.sha)return deletePost({name:note.file,sha:note.sha,label:note.title},{reloadLibrary:false})
 if(!previousRaw){status('当前没有可删除的笔记');return}
 const current=JSON.parse(storedNote(note.id))
 if(current&&!current.deleted&&confirm('将本机笔记《'+(current.title||'未命名笔记')+'》移入回收站？'))delLocal(current)
})
async function deleteArrangeNote(file){
 if(arrange.dirty){arrange.status='请先保存或撤销编排，再删除笔记。';updateArrangeControls();return}
 if(!safe(file))throw Error('此文件需在 GitHub 管理')
 const item=arrange.notesByFile.get(file)
 if(!item?.sha)throw Error('请先刷新编排，获取笔记版本')
 arrange.saving=true;updateArrangeControls()
 try{await deletePost({name:file,sha:item.sha,label:item.title},{reloadLibrary:false})}
 catch(error){arrange.status='删除失败：'+error.message}
 finally{arrange.saving=false;renderArrange()}
}
async function loadLibrary(cloud,page=0){
 $('find').hidden=true
 if(!token)return auth()
 $('list').replaceChildren();$('msg').textContent='读取中…'
 if(cloud)await privateRepo()
 const project=cloud?drafts:repo,path=cloud?'/contents/':directory
 const files=await api(project,path+'?ref=main')
 $('msg').textContent=''
 const matches=files.filter(f=>f.type==='file'&&(cloud?/^draft-[a-z0-9-]+\.json$/.test(f.name):safe(f.name)))
 const batch=matches.slice(page*12,page*12+12)
 $('msg').textContent='正在读取标题…'
 await mapLimit(batch,3,async f=>{
  try{
   const item=await remoteCopy(f,cloud)
   f.label=(item.title||'未命名笔记')+' · '+(item.kind||'普通文章')+(cloud&&item.modified?' · '+new Date(item.modified).toLocaleString():'')
  }catch{f.label=f.name}
 })
 $('msg').textContent=matches.length?'共 '+matches.length+' 篇 · 第 '+(page+1)+' 页':''
 if(page)row('上一页',()=>loadLibrary(cloud,page-1))
 for(const f of batch){
   row(f.label,async()=>{
   if(cloud)await privateRepo()
   const data=await api(project,path+encodeURIComponent(f.name)+'?ref=main')
   if(!data.content)throw Error('文件过大，请在 GitHub 编辑')
   const raw=decode(data.content)
   if(!cloud)return showPublished(parsePost(raw,f.name,data.sha))
   const n=JSON.parse(raw)
   if(!safe(n.file))throw Error('无效的草稿')
   for(const url of new Set(String(n.body).match(assetPattern)||[]))await resolveAsset(url,true)
   const siblings=entries().filter(d=>!d.deleted&&d.cloudName===f.name)
   const old=siblings.find(d=>d.cloudSha===data.sha)||siblings[0]
   if(old&&old.cloudSha===data.sha)return show(old)
   if(old&&old.pending===false)await snapshot(JSON.stringify(old))
   if(old&&old.pending!==false&&!confirm('本机有未同步的修改。保留本机副本，并另开云端版本？'))return
   show({...n,id:old&&old.pending===false?old.id:id(),cloudName:f.name,cloudSha:data.sha,pending:false},{import:true})
  },()=>cloud?deleteDraft(f):deletePost(f))
 }
 if(matches.length>(page+1)*12)row('下一页',()=>loadLibrary(cloud,page+1))
 if(!$('list').children.length)$('msg').textContent=cloud?'暂无私有草稿':'暂无已发布文章'
}
for(const cloud of [false,true])$(cloud?'remote':'posts').onclick=run(()=>loadLibrary(cloud))
async function refreshDraft(){
 if(!$('auto').checked||!token||note.pending!==false||!/^draft-[a-z0-9-]+\.json$/.test(note.cloudName)||$('box').open||mode!=='write')return
 const owner=note,revision=note.cloudSha
 try{
  await privateRepo()
  const data=await api(drafts,'/contents/'+owner.cloudName+'?ref=main')
  if(data.sha===revision)return
  const next=JSON.parse(decode(data.content))
  if(!safe(next.file)||next.file!==owner.file)throw Error('文件不匹配')
  for(const url of new Set(next.body.match(assetPattern)||[]))await resolveAsset(url,true)
  if(note!==owner||owner.pending||owner.cloudSha!==revision||$('box').open||mode!=='write')return
  if(previousRaw!==localStorage.getItem(prefix+owner.id))return
  snapshot(JSON.stringify(owner))
  show({...next,id:owner.id,cloudName:owner.cloudName,cloudSha:data.sha,pending:false},{import:true})
  if(!failed)status('已载入其他设备的更新')
 }catch(e){if(note===owner)status('无法检查云端更新 · '+e.message)}
}
window.addEventListener('focus',()=>{if(!busy)refreshDraft()})
let draining=false,drainTimer
async function drainBackups(){
 if(draining||!token||!$('auto').checked||!navigator.onLine)return
 if(busy){clearTimeout(drainTimer);drainTimer=setTimeout(drainBackups,1500);return}
 draining=true
 try{
  for(const draft of entries()){
   if(!draft.pending||draft.conflicted||draft.importLocal||!draft.queued||draft.deleted||draft.id===note.id)continue
   if(busy||!token||!$('auto').checked)break
   busy=true
   try{
    const raw=JSON.stringify(draft)
    if(storedNote(draft.id)!==raw)continue
    const result=await uploadDraft({...draft})
    if(storedNote(draft.id)!==raw)continue
    Object.assign(draft,result,{pending:false})
    delete draft.queued
    localStorage.setItem(prefix+draft.id,JSON.stringify(draft))
    status('已备份《'+draft.title+'》 · 当前笔记未切换')
   }catch(e){
    if(e.conflict&&storedNote(draft.id)===JSON.stringify(draft)){
     draft.conflicted=true;delete draft.queued
     localStorage.setItem(prefix+draft.id,JSON.stringify(draft))
    }
    status('《'+draft.title+'》未备份 · '+e.message)}
   finally{busy=false}
  }
 }finally{draining=false;scheduleShelf()}
}
function queueBackup(){
 if($('auto').checked&&token&&!draining){clearTimeout(drainTimer);drainTimer=setTimeout(drainBackups,500)}
 clearTimeout(autoTimer)
 if(!$('auto').checked||note.conflicted||note.importLocal||!note.pending||!note.title?.trim()||!token)return
 autoTimer=setTimeout(()=>{
  if(!navigator.onLine){status('离线 · 已暂停自动备份');return}
  if(busy||$('box').open||mode!=='write'){queueBackup();return}
  busy=true
  pushDraft().catch(e=>status('备份失败 · '+e.message)).finally(()=>{busy=false})
 },12000)
}
try{$('auto').checked=localStorage.getItem('bf.auto')==='yes'}catch{}
$('auto').onchange=()=>{
 localStorage.setItem('bf.auto',$('auto').checked?'yes':'no')
 if(note.pending)save(true)
 queueBackup()
 status($('auto').checked?(token?'停笔 12 秒后备份到私库':'请连接 GitHub 后自动备份'):'已关闭自动备份')
}
window.addEventListener('online',()=>{queueBackup();refreshDraft()})
window.addEventListener('offline',()=>status('网络已断开 · 请在联网后确认同步状态'))
$('cloud').onclick=run(pushDraft)
async function pushDraft(){
 clearTimeout(autoTimer)
 if(!token)return auth()
 if(!note.title?.trim())throw Error('先写个标题吧')
 if(note.conflicted){
  if(!confirm('当前是冲突副本。另存为新的私有草稿，保留原云端版本？'))return
  delete note.cloudName;delete note.cloudSha
  note.cloudName='draft-'+id()+'.json'
  delete note.conflicted
 }
 const original=signature(),owner=note,sent=structuredClone(note)
 status('正在检查私有仓库…')
 let result
 try{result=await uploadDraft(sent)}
 catch(e){
  if(e.conflict&&owner===note){
   note.conflicted=true
   if(!save(true))throw Error('云端冲突且本机保存失败，请先下载 .md')
   scheduleShelf()
  }
  throw e
 }
 if(owner!==note)return
 Object.assign(note,result)
 delete note.importLocal
 note.pending=original!==signature()
 scheduleShelf()
 if(save(true))status(note.pending?'旧版已备份 · 新修改待同步':'已同步到私有仓库')
 if(note.pending)queueBackup()
}
async function uploadDraft(sent){
 delete sent.queued;delete sent.importLocal
 await privateRepo()
 const name=sent.cloudName||'draft-'+sent.id+'.json'
 if(!/^draft-[a-z0-9-]+\.json$/.test(name))throw Error('草稿名无效')
 for(const url of new Set(sent.body.match(assetPattern)||[])){
  const path='/contents'+url
  try{await api(drafts,path+'?ref=main');continue}catch(e){if(e.status!==404)throw e}
  let data=await resolveAsset(url)
  if(!data){
   const item=await api(repo,'/contents/source'+url+'?ref=main')
   if(!item.content)throw Error('找不到原图，请重新插入')
   data='data:image/webp;base64,'+item.content.replace(/\s/g,'')
  }
  await api(drafts,path,{message:'Save private attachment',branch:'main',content:data.split(',')[1]})
 }
 const content=encode(JSON.stringify(sent))
 if(content.length>1300000)throw Error('草稿太大，请减少图片')
 let r
 try{r=await api(drafts,'/contents/'+name,{message:'Save private draft',branch:'main',sha:sent.cloudSha,content})}
 catch(e){
  if([409,422].includes(e.status))throw Object.assign(Error('云端版本有变化或提交被拒，已停止同步。打开私有草稿核对，或点存到私有仓库另存副本'),{conflict:true})
  throw e
 }
 return {cloudName:name,cloudSha:r.content.sha}
}
let publication
$('publish').onclick=run(async()=>{
 if(!token)return auth()
 if(!note.title?.trim()||!note.body?.trim()||!safe(note.file))throw Error('请检查标题、正文和文件名')
 status('正在核对文章和目录版本…')
 const base=await api(repo,'/commits/main')
 const outline=await readArrangeOutline(base.sha)
 let published
 try{published=await api(repo,directory+encodeURIComponent(note.file)+'?ref='+base.sha)}
 catch(e){if(e.status!==404)throw e}
 if(published?.sha!==note.sha)throw Error('线上文章已变化。已保留本机内容，请在笔记库打开已发布版本核对')
 publication={base,outline,owner:note,signature:signature()}
 const ordinary=note.kind==='普通文章'
 const choices=$('publishChapters')
 choices.replaceChildren(...outline.chapters.map(c=>{
  const choice=document.createElement('label'),checkbox=document.createElement('input')
  checkbox.type='checkbox';checkbox.value=c.id;checkbox.checked=c.notes.includes(note.file)||c.id===note.importTargetId
  choice.append(checkbox,document.createTextNode(' '+c.title));return choice
 }))
 $('chapter').hidden=ordinary
 $('chapterTitle').value=note.importTargetTitle||(outline.chapters.length?'':'待整理')
 $('summary').textContent='《'+note.title+'》及正文图片将公开到'+(ordinary?'博客，不收录到手册。':'学习手册，不进入博客文章列表（网站访客仍可阅读）。可勾选多个已有章节，也可新建一章。')
 modal('release','确认公开发布')
})
$('confirmPublish').onclick=run(async()=>{
 const {base,outline,owner,signature:original}=publication
 if(owner!==note||original!==signature())throw Error('内容有变化，请重新打开发布窗口')
 const chapters=structuredClone(outline.chapters)
 const targets=new Set()
 if(note.kind!=='普通文章'){
  for(const input of $('publishChapters').querySelectorAll('input:checked'))targets.add(input.value)
  const title=$('chapterTitle').value.trim()
  if(title){
   let existing=chapters.find(c=>c.title===title)
   if(!existing){existing={title,id:freshArrangeId(chapters),notes:[]};chapters.push(existing)}
   targets.add(existing.id)
  }
  if(!targets.size)throw Error('至少勾选一个章节，或输入新章节名称')
 }
 const raw=front(),parsed=parsePost(raw,note.file,'')
 if(encode(raw).length>1300000)throw Error('文章过大，请将旧的内嵌图片重新插入')
 const entry=(path,content)=>({path,content,mode:'100644',type:'blob'})
 const path='source/_posts/'+note.file
 const {sha}=await api(repo,'/git/blobs',{content:encode(raw),encoding:'base64'},'POST')
 const tree=[{path,sha,mode:'100644',type:'blob'}]
 let outlineChanged=false
 for(const c of chapters){
  const has=c.notes.includes(note.file),wants=targets.has(c.id)
  if(has===wants)continue
  if(wants)c.notes.push(note.file)
  else c.notes=c.notes.filter(f=>f!==note.file)
  outlineChanged=true
 }
 if(outlineChanged)tree.push(entry('source/_data/docs-outline.yml',dump({...outline.document,chapters},{lineWidth:-1,noRefs:true})))
 $('msg').textContent='正在提交文章、图片和目录…'
 for(const url of assets()){
  const data=await resolveAsset(url)
  if(!data){await api(repo,'/contents/source'+url+'?ref='+base.sha);continue}
  const blob=await api(repo,'/git/blobs',{content:data.split(',')[1],encoding:'base64'},'POST')
  tree.push({path:'source'+url,sha:blob.sha,type:'blob',mode:'100644'})
 }
 const result=await api(repo,'/git/trees',{base_tree:base.commit.tree.sha,tree},'POST')

 if(!sha)throw Error('无法确认文章版本，未更新网站')
 const commit=await api(repo,'/git/commits',{message:'Publish '+note.file,tree:result.sha,parents:[base.sha]},'POST')
 await api(repo,'/git/refs/heads/main',{sha:commit.sha,force:false},'PATCH')
 note.sha=sha;note.meta=parsed.meta;note.pending=true
 delete note.importLocal;delete note.importTargetId;delete note.importTargetTitle
 if(!arrange.dirty&&arrange.loaded){arrange.loaded=false;arrangeListsReady=false}
 $('box').close()
 if(save(true)){status('已提交 · 等待 GitHub 部署');preview();notifyDesk('submitted')}
 queueBackup()
})
function arrangeSafeId(value){
 return typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value)
}
function freshArrangeId(chapters=arrange.chapters){
 let value
 do{value='ch-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}while(chapters.some(chapter=>chapter.id===value))
 return value
}
function currentArrangeJson(){
 return JSON.stringify({scheme:arrange.scheme,chapters:arrange.chapters.map(chapter=>({...chapter,title:(chapter.title||'').trim(),notes:chapter.notes}))})
}
function snapshotArrange(){
 return JSON.stringify({scheme:arrange.scheme,chapters:arrange.chapters.map(chapter=>({...chapter,notes:[...chapter.notes]}))})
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
 $('arrangeNumbering').disabled=!ready
 $('arrangeNumbering').value=arrange.scheme
 $('arrangeNumberHint').textContent=numberingExamples[arrange.scheme]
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
 arrange.chapters=hierarchyOrder(arrange.chapters)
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
 const dateText=String(meta.date??'')
 const timestamp=Date.parse(/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(dateText)?dateText.replace(' ','T')+'+08:00':dateText)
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
   const parsed=parseArrangeFrontmatter(decode(data.content),entry.path.slice(prefix.length))
   return parsed?{...parsed,sha:data.sha}:null
  }catch(error){
   if(error.status===404)return null
   throw error
  }
 })
 return notes.filter(Boolean).sort((a,b)=>b.timestamp-a.timestamp||a.title.localeCompare(b.title,'zh'))
}
function normalizeArrangeOutline(raw){
 if(!raw.trim())return {chapters:[]}
 let data
 try{data=load(raw,{schema:JSON_SCHEMA})||{}}catch(error){throw Error('目录清单格式有误：'+error.message)}
 if(!data||typeof data!=='object'||Array.isArray(data))data={}
 const entries=Array.isArray(data.chapters)?data.chapters:[]
 const usedIds=new Set(),chapters=[]
 for(const entry of entries){
  const object=entry&&typeof entry==='object'?entry:{title:entry}
  const title=String(object.title||object.name||'未命名章节').trim()||'未命名章节'
  let chapterId=arrangeSafeId(object.id)?object.id:''
  if(!chapterId||usedIds.has(chapterId)){
   do{chapterId='ch-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}while(usedIds.has(chapterId))
  }
  usedIds.add(chapterId)
  const notes=[],usedFiles=new Set()
  for(const ref of Array.isArray(object.notes)?object.notes:[]){
   if(typeof ref!=='string'||!ref.trim())continue
   const file=ref.trim().replaceAll('\\','/')
   if(usedFiles.has(file))continue
   usedFiles.add(file)
   notes.push(file)
  }
  chapters.push({...object,id:chapterId,title,notes})
 }
 return {...data,chapters}
}
async function readArrangeOutline(ref='main'){
 try{
  const data=await api(repo,outlinePath+'?ref='+encodeURIComponent(ref))
  if(!data.content&&data.size)throw Error('无法读取目录，已停止更新')
  const document=normalizeArrangeOutline(data.content?decode(data.content):'')
  return {document,chapters:document.chapters,scheme:normalizeScheme(document.numbering),sha:data.sha||''}
 }catch(error){
  if(error.status===404)return {document:{chapters:[]},chapters:[],scheme:'mixed',sha:''}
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
  arrange.chapters=hierarchyOrder(outline.chapters)
  arrange.document=outline.document;arrange.scheme=outline.scheme
  if(!arrangeFoldInitialized){
   arrangeFoldInitialized=true
   try{
    const reading=embedded?parent.document.querySelector('.toc-chapter-btn.selected,.toc-chapter-btn[aria-pressed="true"]')?.dataset.sec:query.get('sec')
    if(reading)revealArrangeChapter(arrangeChapter(reading),true)
   }catch{}
  }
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
 const chapters=arrange.chapters.map(chapter=>({...chapter,title:(chapter.title||'').trim()||'未命名章节',notes:[...chapter.notes]}))
 const document={...arrange.document,numbering:arrange.scheme,chapters}
 const raw='# 学习手册章节目录。由笔记工坊的「编排」维护。\n# 章节顺序、章节标题、每章包含的笔记及顺序，以本文件为准。\n'+dump(document,{lineWidth:-1,noRefs:true})
 arrange.saving=true
 arrange.status=''
 updateArrangeControls()
 try{
  const payload={message:'Update learning guide outline',branch:'main',content:encode(raw)}
  if(arrange.outlineSha)payload.sha=arrange.outlineSha
  const response=await api(repo,outlinePath,payload)
  if(response.content?.sha)arrange.outlineSha=response.content.sha
  arrange.chapters=chapters;arrange.document=document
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
 const previous=JSON.parse(arrange.history.pop())
 arrange.chapters=previous.chapters;arrange.scheme=previous.scheme
 arrange.dirty=currentArrangeJson()!==arrange.baseline
 arrange.status=''
 renderArrange()
}
const chapterParts=title=>String(title||'').split('/').map(s=>s.trim()).filter(Boolean)
const chapterPath=title=>chapterParts(title).join(' / ')
const isChildPath=(title,parent)=>!!chapterPath(parent)&&chapterPath(title).startsWith(chapterPath(parent)+' / ')
function hierarchyOrder(chapters){
 const root={children:new Map(),rows:[]}
 for(const chapter of chapters){
  let node=root
  for(const part of chapterParts(chapter.title)){
   if(!node.children.has(part))node.children.set(part,{children:new Map(),rows:[]})
   node=node.children.get(part)
  }
  node.rows.push(chapter)
 }
 const flatten=node=>[...node.rows,...[...node.children.values()].flatMap(flatten)]
 return flatten(root)
}
function revealArrangeChapter(chapter,openSelf=false){
 if(!chapter)return
 for(const parent of arrange.chapters)if(isChildPath(chapter.title,parent.title))arrangeOpen.add(parent.id)
 if(openSelf)arrangeOpen.add(chapter.id)
 if($('arrangeFind').value.trim())arrangeRevealId=chapter.id
}
function cancelArrangeFoldAnimations(){
 for(const animation of arrangeFoldAnimations)animation.cancel()
 arrangeFoldAnimations=[]
 for(const [element,state] of arrangeFoldTransient){
  element.hidden=state.hidden;element.inert=state.inert;element.style.overflow=state.overflow
 }
 arrangeFoldTransient.clear()
}
function animateArrangeFold(element,height,show,isCard=false){
 if(!height)return
 const style=getComputedStyle(element),open={height:height+'px',opacity:1},closed={height:'0px',opacity:0}
 if(isCard){
  for(const name of ['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth','marginBottom']){
   open[name]=style[name];closed[name]=name==='marginBottom'?'-8px':'0px'
  }
 }
 const state={hidden:!show,inert:element.inert,overflow:element.style.overflow}
 arrangeFoldTransient.set(element,state)
 element.hidden=false;element.inert=!show||state.inert;element.style.overflow='hidden'
 const animation=element.animate(show?[closed,open]:[open,closed],{duration:320,easing:'cubic-bezier(.22,.68,.26,1)'})
 arrangeFoldAnimations.push(animation)
 animation.finished.then(()=>{
  if(arrangeFoldTransient.get(element)!==state)return
  element.hidden=state.hidden;element.inert=state.inert;element.style.overflow=state.overflow
  arrangeFoldTransient.delete(element)
 }).catch(()=>{})
}
function toggleArrangeFold(section){
 if(!section||$('arrangeFind').value.trim())return
 cancelArrangeFoldAnimations()
 const chapterId=section.dataset.chapterId
 const body=section.querySelector('.arrange-chapter-body'),cards=[...$('arrangeChapters').querySelectorAll('.arrange-chapter')]
 const before=new Map(cards.filter(card=>!card.hidden).map(card=>[card,card.getBoundingClientRect().height]))
 const bodyBefore=body.hidden?0:body.getBoundingClientRect().height
 if(arrangeOpen.has(chapterId))arrangeOpen.delete(chapterId);else arrangeOpen.add(chapterId)
 filterArrangeRows(true)
 if(window.bfMotionReduced?.()||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const measurements=cards.map(card=>({card,was:before.get(card),visible:!card.hidden,height:card.hidden?0:card.getBoundingClientRect().height}))
 const bodyAfter=body.hidden?0:body.getBoundingClientRect().height
 for(const {card,was,visible,height} of measurements){
  if(visible&&!was)animateArrangeFold(card,height,true,true)
  else if(!visible&&was)animateArrangeFold(card,was,false,true)
 }
 if(bodyBefore&&body.hidden)animateArrangeFold(body,bodyBefore,false)
 else if(!bodyBefore&&bodyAfter)animateArrangeFold(body,bodyAfter,true)
}
function beginArrangeRename(input){
 if(!input)return
 input.readOnly=false;input.dataset.renameHistory='0'
 input.setAttribute('aria-label','章节标题')
 input.focus();input.select()
}
let movingChapterId=''
function addChildChapter(parentId){
 const parent=arrangeChapter(parentId)
 if(!parent)return
 pushArrangeHistory()
 const chapterId=freshArrangeId()
 let title=chapterPath(parent.title)+' / 新章节',n=2
 while(arrange.chapters.some(c=>chapterPath(c.title)===title))title=chapterPath(parent.title)+' / 新章节 '+n++
 let at=arrange.chapters.findIndex(c=>c.id===parentId)+1
 for(let i=at;i<arrange.chapters.length;i++)if(isChildPath(arrange.chapters[i].title,parent.title))at=i+1
 arrange.chapters.splice(at,0,{id:chapterId,title,notes:[]})
 revealArrangeChapter(arrangeChapter(chapterId),true)
 arrange.focusChapterId=chapterId;markArrangeDirty();renderArrange()
}
function openChapterMove(chapterId){
 const chapter=arrangeChapter(chapterId)
 if(!chapter)return
 movingChapterId=chapterId
 $('chapterMoveLabel').textContent='移动「'+chapter.title+'」及其子章节'
 const options=[new Option('顶层（取消嵌套）','')]
 for(const c of arrange.chapters)if(c.id!==chapterId&&!isChildPath(c.title,chapter.title))options.push(new Option(c.title,c.id))
 $('chapterParent').replaceChildren(...options)
 const parent=chapterParts(chapter.title).slice(0,-1).join(' / ')
 $('chapterParent').value=arrange.chapters.find(c=>chapterPath(c.title)===parent)?.id||''
 $('chapterMoveMessage').textContent='';$('chapterMoveDialog').showModal()
}
function moveChapter(){
 const chapter=arrangeChapter(movingChapterId),parent=arrangeChapter($('chapterParent').value)
 if(!chapter)return
 const source=chapterPath(chapter.title),target=(parent?chapterPath(parent.title)+' / ':'')+chapterParts(source).at(-1)
 if(parent&&(parent.id===chapter.id||isChildPath(parent.title,source)))return
 if(source===target){$('chapterMoveDialog').close();return}
 const subtree=arrange.chapters.filter(c=>c.id===chapter.id||isChildPath(c.title,source))
 const others=arrange.chapters.filter(c=>!subtree.includes(c))
 const names=subtree.map(c=>target+chapterPath(c.title).slice(source.length))
 if(others.some(c=>names.includes(chapterPath(c.title)))){
  $('chapterMoveMessage').textContent='目标位置存在同名章节，请先修改名称。';return
 }
 pushArrangeHistory()
 subtree.forEach((c,i)=>{c.title=names[i]})
 let at=others.length
 if(parent){at=others.findIndex(c=>c.id===parent.id)+1;for(let i=at;i<others.length;i++)if(isChildPath(others[i].title,parent.title))at=i+1}
 others.splice(at,0,...subtree)
 arrange.chapters=others;revealArrangeChapter(chapter);markArrangeDirty();$('chapterMoveDialog').close();renderArrange()
}
$('chapterMoveCancel').onclick=()=>$('chapterMoveDialog').close()
$('chapterMoveConfirm').onclick=moveChapter
function addArrangeChapter(){
 if(!arrange.loaded||arrange.loading||arrange.saving)return
 pushArrangeHistory()
 const chapterId=freshArrangeId()
 arrange.chapters.push({id:chapterId,title:'新章节',notes:[]})
 revealArrangeChapter(arrangeChapter(chapterId),true)
 arrange.focusChapterId=chapterId
 markArrangeDirty()
 renderArrange()
}
let numberingChapterId=''
let arrangeNumberMap=new Map()
const numberingExamples={mixed:'一、章节 → 1.1 小节 → 1.1.1 笔记',decimal:'1. 章节 → 1.1 小节 → 1.1.1 笔记',local:'1. 章节 → 1. 小节 → 1. 笔记',manual:'保留标题，完全由你手写编号'}
function numberingPreview(chapters=arrange.chapters){
 return formatChapterNumbers(chapters.map(c=>({...c,notes:c.notes.map(file=>arrange.notesByFile.get(file)).filter(Boolean)})),arrange.scheme)
}
function openChapterNumber(chapterId){
 const chapter=arrangeChapter(chapterId)
 if(!chapter)return
 numberingChapterId=chapterId
 $('chapterNumberTitleText').textContent=chapter.title
 $('chapterNumberInput').value=typeof chapter.numberOverride==='string'?chapter.numberOverride:''
 $('chapterNumberStatus').textContent=titleNumber(chapterParts(chapter.title).at(-1))?'标题已含手写编号，将保留原文；如需替换，请先编辑标题。':'留空不等于关闭编号；可点下方「不编号」。'
 $('chapterNumberDialog').showModal()
 $('chapterNumberInput').focus()
}
function applyChapterNumber(kind){
 const chapter=arrangeChapter(numberingChapterId)
 if(!chapter||arrange.loading||arrange.saving)return
 const raw=$('chapterNumberInput').value.trim()
 let value
 if(kind==='custom'){
  if(raw.length>35||!bareNumber(raw)){$('chapterNumberStatus').textContent='请输入有效编号，例如 3、3.2、三、';return}
  if(titleNumber(chapterParts(chapter.title).at(-1))){$('chapterNumberStatus').textContent='标题已含手写编号。请先编辑标题移除原编号，再设置自定义编号。';return}
  value=raw
 }else if(kind==='none')value=''
 if(chapter.numberOverride===value){$('chapterNumberDialog').close();return}
 if(value){
  const sample=arrange.chapters.map(c=>c===chapter?{...c,numberOverride:value}:c)
  const formatted=numberingPreview(sample),desired=formatted.get(chapter.id)?.path.join('.')
  const occupied=[...formatted].some(([id,info])=>(id!==chapter.id&&info.explicit&&info.path.join('.')===desired)||[...info.notes.values()].some(n=>n.explicit&&n.path.join('.')===desired))
  if(occupied){$('chapterNumberStatus').textContent='这个编号已有手写或自定义条目使用，请选择其他编号。';return}
 }
 pushArrangeHistory()
 if(value===undefined)delete chapter.numberOverride;else chapter.numberOverride=value
 $('chapterNumberDialog').close();markArrangeDirty();renderArrange()
 $('arrangeChapters').querySelector(`[data-chapter-id="${chapter.id}"] [data-action="chapter-number"]`)?.focus({preventScroll:true})
}
$('arrangeNumbering').addEventListener('change',()=>{
 if(!arrange.loaded||arrange.loading||arrange.saving)return
 const next=normalizeScheme($('arrangeNumbering').value)
 if(next===arrange.scheme)return
 pushArrangeHistory();arrange.scheme=next;markArrangeDirty();renderArrange()
})
$('chapterNumberInherit').onclick=()=>applyChapterNumber('inherit')
$('chapterNumberNone').onclick=()=>applyChapterNumber('none')
$('chapterNumberCustom').onclick=()=>applyChapterNumber('custom')
$('chapterNumberCancel').onclick=()=>$('chapterNumberDialog').close()
$('chapterNumberInput').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();applyChapterNumber('custom')}})
function noteRowHtml(file,chapterId,index,total,candidate){
 const meta=arrange.notesByFile.get(file)
 if(!meta){
  return `<article class="arrange-note invalid" data-file="${esc(file)}"><div class="arrange-note-main"><strong>清单里有一篇无效笔记</strong><small>${esc(file)} · 文件不存在或分类不符合</small></div><div class="arrange-note-actions"><button type="button" data-action="note-remove">移除</button></div></article>`
 }
 const prefix=arrangeNumberMap.get(chapterId)?.notes.get(file)?.prefix||''
 const number=prefix?`<span class="arrange-note-number">${esc(prefix)}</span>`:''
 const place=`<button type="button" data-action="note-place" aria-label="安排 ${esc(meta.title)} 的位置">放到…</button>`
 const remove=safe(file)?'<button class="note-delete" type="button" data-action="note-delete">删除</button>':''
 const arrows=candidate?'':`<button type="button" data-action="note-up" title="上移" aria-label="上移 ${esc(meta.title)}"${index===0?' disabled':''}>↑</button><button type="button" data-action="note-down" title="下移" aria-label="下移 ${esc(meta.title)}"${index===total-1?' disabled':''}>↓</button>`
 return `<article class="arrange-note" data-file="${esc(file)}"><span class="note-drag" aria-hidden="true">⋮⋮</span><div class="arrange-note-main"><strong>${number}${esc(meta.title)}</strong><small><span class="arrange-kind">${esc(meta.type)}</span>${esc(file)}</small></div><div class="arrange-note-actions">${place}${arrows}${remove}</div></article>`
}
function chapterRowHtml(chapter,index,total){
 const preview=arrangeNumberMap.get(chapter.id)
 const number=preview?.manual?'手写':preview?.prefix||'无编号'
 const rows=chapter.notes.map((file,noteIndex)=>noteRowHtml(file,chapter.id,noteIndex,chapter.notes.length,false)).join('')
 const parentName=chapterParts(chapter.title).slice(0,-1).join(' / ')
 const siblings=arrange.chapters.filter(c=>chapterParts(c.title).slice(0,-1).join(' / ')===parentName)
 const siblingIndex=siblings.indexOf(chapter)
 return `<section class="arrange-chapter" data-depth="${Math.min(8,Math.max(0,chapterParts(chapter.title).length-1))}" data-chapter-id="${esc(chapter.id)}"><div class="arrange-chapter-head"><button type="button" class="chapter-fold" data-action="chapter-fold" aria-expanded="false" aria-controls="arrange-body-${esc(chapter.id)}" aria-label="展开 ${esc(chapter.title)}"><span aria-hidden="true"></span></button><span class="chapter-drag" aria-hidden="true" title="拖到章节中间成为子章节；拖到上下边缘可以排序">⋮⋮</span><button type="button" class="chapter-number" data-action="chapter-number" aria-haspopup="dialog" aria-label="自定义 ${esc(chapter.title)} 的编号" title="自定义本章编号">${esc(number)}</button><input class="arrange-title" data-chapter-id="${esc(chapter.id)}" value="${esc(chapter.title)}" readonly aria-label="章节标题，按 Enter 展开或收起，F2 重命名" title="单击展开或收起，点击铅笔重命名" placeholder="章节标题"><span class="arrange-count">${chapter.notes.length} 篇</span><div class="arrange-chapter-actions"><button type="button" data-action="chapter-rename" title="重命名（F2）" aria-label="重命名章节">✎</button><button type="button" data-action="chapter-child" title="在本章下创建子章节">＋ 子章节</button><button type="button" data-action="chapter-move" title="移动整章及子章节">移动…</button><button type="button" data-action="chapter-up" title="上移同级章节" aria-label="上移章节"${siblingIndex===0?' disabled':''}>↑</button><button type="button" data-action="chapter-down" title="下移同级章节" aria-label="下移章节"${siblingIndex===siblings.length-1?' disabled':''}>↓</button><button type="button" data-action="chapter-delete">删除</button></div></div><div class="arrange-chapter-body" id="arrange-body-${esc(chapter.id)}"><div class="arrange-notes" data-notes-list="chapter" data-chapter-id="${esc(chapter.id)}">${rows}</div></div></section>`
}
let arrangeListsReady=false;
function renderArrangeLists(){
 cancelArrangeFoldAnimations()
 arrangeListsReady=true;
 arrangeNumberMap=numberingPreview()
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
 filterArrangeRows()
 if(arrange.focusChapterId){
  const input=$('arrangeChapters').querySelector(`.arrange-title[data-chapter-id="${arrange.focusChapterId}"]`)
  if(input)beginArrangeRename(input)
  arrange.focusChapterId=''
 }
}
let arrangeChapterDrag=null,arrangeDropIntent=null
function clearArrangeDropCue(){
 $('arrangeChapters').querySelectorAll('[data-chapter-drop]').forEach(el=>{delete el.dataset.chapterDrop;delete el.dataset.chapterDropLabel})
}
function chapterDragPoint(event){
 const pointer=event?.touches?.[0]||event?.changedTouches?.[0]||event
 if(!arrangeChapterDrag||!Number.isFinite(pointer?.clientX)||!Number.isFinite(pointer?.clientY))return
 const {clientX:x,clientY:y}=pointer
 const candidates=document.elementsFromPoint(x,y).map(el=>el.closest('.arrange-chapter')).filter(Boolean)
 const targetEl=candidates.find(el=>el.parentElement===$('arrangeChapters')&&el.dataset.chapterId!==arrangeChapterDrag&&!el.hidden)
 clearArrangeDropCue();arrangeDropIntent=null
 if(!targetEl)return
 const chapter=arrangeChapter(arrangeChapterDrag),target=arrangeChapter(targetEl.dataset.chapterId)
 if(!chapter||!target)return
 const card=targetEl.getBoundingClientRect(),head=targetEl.querySelector('.arrange-chapter-head').getBoundingClientRect()
 const edge=Math.min(12,head.height*.28)
 let kind=y<head.top+edge?'before':y>card.bottom-edge||y>=head.bottom-edge&&y<=head.bottom?'after':'inside'
 const parentOf=c=>chapterParts(c.title).slice(0,-1).join(' / ')
 let reason=''
 if(isChildPath(target.title,chapter.title))reason='不能拖入自己的子章节'
 else if(kind!=='inside'&&parentOf(chapter)!==parentOf(target))reason='中间区域可设为子章节'
 else if(kind==='inside'){
  const dest=chapterPath(target.title)+' / '+chapterParts(chapter.title).at(-1)
  if(dest===chapterPath(chapter.title))reason='已经是此章节的子章节'
  else if(arrange.chapters.some(c=>c.id!==chapter.id&&!isChildPath(c.title,chapter.title)&&(chapterPath(c.title)===dest||isChildPath(c.title,dest))))reason='目标下已有同名章节'
 }
 const label=reason||(kind==='inside'?'放入此章节 · 成为子章节':kind==='before'?'放在此章节前':'放在此章节后')
 targetEl.dataset.chapterDrop=reason?'invalid':kind
 targetEl.dataset.chapterDropLabel=label
 if(!reason)arrangeDropIntent={chapterId:chapter.id,targetId:target.id,kind}
}
function beginArrangeChapterDrag({item}){
 arrangeChapterDrag=item.dataset.chapterId
 arrangeDropIntent=null;clearArrangeDropCue()
}
function finishArrangeChapterDrag(){
 const intent=arrangeDropIntent
 arrangeChapterDrag=arrangeDropIntent=null;clearArrangeDropCue()
 clearTimeout(arrangeSyncTimer)
 arrangeSyncTimer=setTimeout(()=>{
  if(!arrange.loaded||arrange.loading||arrange.saving)return
  const chapter=intent&&arrangeChapter(intent.chapterId),target=intent&&arrangeChapter(intent.targetId)
  if(!chapter||!target)return
  const moving=arrange.chapters.filter(c=>c===chapter||isChildPath(c.title,chapter.title))
  if(moving.includes(target))return
  const others=arrange.chapters.filter(c=>!moving.includes(c))
  let at=others.indexOf(target)
  if(intent.kind!=='before'){at++;while(at<others.length&&isChildPath(others[at].title,target.title))at++}
  if(intent.kind==='inside'){
   const old=chapterPath(chapter.title),dest=chapterPath(target.title)+' / '+chapterParts(old).at(-1)
   const names=moving.map(c=>dest+chapterPath(c.title).slice(old.length))
   if(dest===old||others.some(c=>names.includes(chapterPath(c.title))||isChildPath(c.title,dest)))return
   pushArrangeHistory()
   moving.forEach((c,i)=>{c.title=names[i]})
   others.splice(at,0,...moving);arrange.chapters=others
   revealArrangeChapter(target,true)
   arrange.status='已移动到「'+target.title+'」下，保存后生效'
  }else{
   others.splice(at,0,...moving)
   if(others.every((c,i)=>c===arrange.chapters[i]))return
   pushArrangeHistory();arrange.chapters=others
   arrange.status='已重新排序，保存后生效'
  }
  markArrangeDirty(false);renderArrange()
 },0)
}
for(const event of ['dragover','pointermove','touchmove'])document.addEventListener(event,chapterDragPoint,{capture:true,passive:true})
function queueArrangeSync(){
 clearTimeout(arrangeSyncTimer)
 arrangeSyncTimer=setTimeout(()=>{
  if(!arrange.loaded||arrange.loading||arrange.saving)return
  const elements=[...$('arrangeChapters').children].filter(element=>element.matches('.arrange-chapter'))
  if(!elements.length)return
  const old=new Map(arrange.chapters.map(chapter=>[chapter.id,chapter]))
  arrange.chapters=elements.map(element=>{
   const chapterId=element.dataset.chapterId
   const previous=old.get(chapterId)||{id:chapterId,title:'',notes:[]}
   const titleInput=element.querySelector('.arrange-title')
   return {
    ...previous,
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
 if(!arrange.loaded||!token||$('arrangeFind').value.trim())return
 const chapters=$('arrangeChapters')
 if(arrange.chapters.length){
  arrangeSortables.push(Sortable.create(chapters,{
   animation:window.bfMotionReduced?.()?0:280,
   easing:'cubic-bezier(.25,.60,.30,1)',
   handle:'.chapter-drag',
   draggable:'.arrange-chapter',
   ghostClass:'arrange-ghost',
   chosenClass:'arrange-chosen',
   onMove:(_event,originalEvent)=>{chapterDragPoint(originalEvent);return false},
   onStart:beginArrangeChapterDrag,
   onEnd:finishArrangeChapterDrag,
  }))
 }
 for(const list of $('arrangeMain').querySelectorAll('.arrange-notes[data-notes-list]')){
  if(list.closest('[hidden]'))continue
  arrangeSortables.push(Sortable.create(list,{
   animation:window.bfMotionReduced?.()?0:280,
   easing:'cubic-bezier(.25,.60,.30,1)',
   group:'arrange-notes',
   onMove:({to,from,dragged})=>to===from||![...to.children].some(row=>row!==dragged&&row.dataset.file===dragged.dataset.file),
   handle:'.note-drag',
   draggable:'.arrange-note:not(.invalid)',
   ghostClass:'arrange-ghost',
   chosenClass:'arrange-chosen',
   onStart:()=>{pushArrangeHistory();$('arrangeWorkspace').classList.add('arrange-note-dragging')},
   onEnd:()=>{$('arrangeWorkspace').classList.remove('arrange-note-dragging');queueArrangeSync()},
  }))
 }
}
function renderArrange(reuseLists=false){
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
 if(!reuseLists||!arrangeListsReady)renderArrangeLists()
 else if(!arrangeSortables.length)setupArrangeSortables()
 updateArrangeControls()
}
function enterWriterView(pane){window.bfReveal?.(pane)}
function setMode(next,syncUrl=true){
 const previous=mode
 mode=next
 document.body.classList.toggle('arranging',next==='arrange')
 $('editorMain').hidden=next==='arrange'
 $('arrangeMain').hidden=next!=='arrange'
 $('modeSwitch').textContent=next==='arrange'?'返回写作':'编排'
 if(syncUrl&&!embedded){
  const params=new URLSearchParams(location.search)
  if(next==='arrange')params.set('view','arrange')
  else params.delete('view')
  const search=params.toString()
  history.replaceState(null,'',location.pathname+(search?'?'+search:'')+location.hash)
 }
 if(next==='arrange')renderArrange(true)
 notifyDesk('mode',next)
 if(previous!==next){
  const pane=$(next==='arrange'?'arrangeMain':'editorMain');
  enterWriterView(pane);
 }
}
function toggleArrangement(){
 if(mode==='arrange'){setMode('write');return}
 setMode('arrange')
 if(!arrange.loaded&&!arrange.loading&&!arrange.error)loadArrange()
}
function onArrangeClick(event){
 const button=event.target.closest?.('button[data-action]')
 if(!button){
  const header=event.target.closest?.('.arrange-chapter-head')
  if(header&&!event.target.closest('.chapter-drag,input:not([readonly])'))toggleArrangeFold(header.closest('.arrange-chapter'))
  return
 }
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
 if(action==='chapter-fold'&&chapterEl){toggleArrangeFold(chapterEl);return}
 if(action==='chapter-rename'&&chapterEl){beginArrangeRename(chapterEl.querySelector('.arrange-title'));return}
 if(action==='chapter-number'&&chapterEl){openChapterNumber(chapterEl.dataset.chapterId);return}
 if(action==='note-delete'&&noteEl){run(()=>deleteArrangeNote(noteEl.dataset.file))();return}
 if(action==='note-place'&&noteEl){openPlacement(noteEl.dataset.file,chapterEl?.dataset.chapterId||'');return}
 if(action==='chapter-child'&&chapterEl){addChildChapter(chapterEl.dataset.chapterId);return}
 if(action==='chapter-move'&&chapterEl){openChapterMove(chapterEl.dataset.chapterId);return}
 if(action==='chapter-up'||action==='chapter-down'){
  if(!chapterEl)return
  const chapter=arrangeChapter(chapterEl.dataset.chapterId)
  if(!chapter)return
  const parentOf=c=>chapterParts(c.title).slice(0,-1).join(' / ')
  const siblings=arrange.chapters.filter(c=>parentOf(c)===parentOf(chapter))
  const index=siblings.indexOf(chapter),target=siblings[index+(action==='chapter-up'?-1:1)]
  if(!target)return
  pushArrangeHistory()
  const moving=arrange.chapters.filter(c=>c.id===chapter.id||isChildPath(c.title,chapter.title))
  const others=arrange.chapters.filter(c=>!moving.includes(c))
  let at=others.indexOf(target)
  if(action==='chapter-down'){at++;while(at<others.length&&isChildPath(others[at].title,target.title))at++}
  others.splice(at,0,...moving);arrange.chapters=others
  markArrangeDirty()
  renderArrange()
  return
 }
 if(action==='chapter-delete'){
  if(!chapterEl)return
  if(!confirm('删除这个章节？只移除本章的引用。没有其他引用的笔记会回到「未编排」，原文不会被删除。'))return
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
function filterArrangeRows(foldChanged=false){
 cancelArrangeFoldAnimations()
 const q=$('arrangeFind').value.trim().toLowerCase()
 const tokens=q.split(/\s+/).filter(Boolean),matches=new Set(),visible=new Set()
 const sections=[...$('arrangeChapters').querySelectorAll('.arrange-chapter')]
 for(const section of sections){
  const chapter=arrangeChapter(section.dataset.chapterId),title=chapter?.title||''
  let match=tokens.every(term=>title.toLowerCase().includes(term))
  for(const row of section.querySelectorAll('.arrange-note')){
   const note=arrange.notesByFile.get(row.dataset.file)
   const info=[title,note?.title,row.dataset.file,note?.type].join(' ').toLowerCase()
   const found=tokens.every(term=>info.includes(term))
   row.hidden=!found&&!(q&&chapter.id===arrangeRevealId)
   if(found){matches.add(row.dataset.file);match=true}
  }
  if(q&&(match||chapter.id===arrangeRevealId)){
   visible.add(chapter.id)
   for(const parent of arrange.chapters)if(isChildPath(title,parent.title))visible.add(parent.id)
  }
 }
 for(const section of sections){
  const chapter=arrangeChapter(section.dataset.chapterId),title=chapter.title
  const open=!!q||arrangeOpen.has(chapter.id)
  section.hidden=q?!visible.has(chapter.id):arrange.chapters.some(parent=>isChildPath(title,parent.title)&&!arrangeOpen.has(parent.id))
  section.dataset.open=String(open)
  section.querySelector('.arrange-chapter-body').hidden=!open
  const fold=section.querySelector('.chapter-fold')
  fold.setAttribute('aria-expanded',String(open))
  fold.setAttribute('aria-label',(open?'收起 ':'展开 ')+title)
  fold.title=q?'搜索期间自动展开章节':(open?'收起本章及子章节':'展开本章')
  fold.disabled=!!q
 }
 for(const row of $('arrangeCandidates').querySelectorAll('.arrange-note')){
  const note=arrange.notesByFile.get(row.dataset.file),info=[note?.title,row.dataset.file,note?.type,'未编排'].join(' ').toLowerCase()
  row.hidden=!tokens.every(term=>info.includes(term))
  if(!row.hidden)matches.add(row.dataset.file)
 }
 $('arrangeFindClear').hidden=!q
 $('arrangeFindStatus').textContent=q?(matches.size?'找到 '+matches.size+' 篇（清空搜索可拖拽）':'没有找到笔记'):'';
 $('arrangeWorkspace').classList.toggle('is-filtering',!!q)
 if(q)destroyArrangeSortables();else if(foldChanged||!arrangeSortables.length)setupArrangeSortables()
}
let placement=null;
function openPlacement(file,sourceId){
 const note=arrange.notesByFile.get(file);if(!note)return;
 placement={file,sourceId,targetId:''};
 $('placeTitle').textContent='放到章节 · '+note.title;
 const source=arrangeChapter(sourceId),paths=arrange.chapters.filter(c=>c.id!==sourceId&&c.notes.includes(file)).map(c=>c.title);
 $('placeCurrent').textContent=source?'当前位置：'+source.title+(paths.length?'；还在：'+paths.join('、'):''):(paths.length?'已在：'+paths.join('、'):'这篇笔记还未编排');
 $('placeFind').value='';$('placeNew').value='';$('placeNewDetails').open=false;
 $('placeMessage').textContent='';$('placeRemove').hidden=$('placeReference').hidden=!sourceId;
 $('placeMove').textContent=sourceId?'移动到':'放入章节';
 renderPlacementTargets();$('placeDialog').showModal();$('placeFind').focus();
}
function renderPlacementTargets(){
 if(!placement)return;
 const filter=$('placeFind').value.trim().toLowerCase();
 const targets=arrange.chapters.filter(c=>!c.notes.includes(placement.file)&&c.title.toLowerCase().includes(filter));
 if(!targets.some(c=>c.id===placement.targetId))placement.targetId='';
 $('placeTargets').replaceChildren(...targets.map(c=>{
  const button=document.createElement('button');button.type='button';button.dataset.placeTarget=c.id;
  button.setAttribute('aria-pressed',String(c.id===placement.targetId));
  button.textContent=c.title;return button;
 }));
 if(!targets.length){const hint=document.createElement('p');hint.textContent=filter?'没有符合的章节':'没有可选的章节，可以新建一个。';$('placeTargets').append(hint)}
 updatePlacementButtons();
}
function updatePlacementButtons(){
 const can=!!(placement?.targetId||$('placeNew').value.trim());
 $('placeMove').disabled=$('placeReference').disabled=!can;
}
function applyPlacement(action){
 if(!placement||arrange.saving||arrange.loading)return;
 const {file,sourceId,targetId}=placement,source=arrangeChapter(sourceId);
 const title=$('placeNew').value.trim();
 let target=title?arrange.chapters.find(c=>c.title===title):arrangeChapter(targetId);
 if(action==='remove'){
  if(!source?.notes.includes(file))return;
 }else if(target?.notes.includes(file)){
  $('placeMessage').textContent='这篇笔记已在该章节，请选其他章节。';return;
 }else if(!target&&!title){
  $('placeMessage').textContent='先选择或新建一个目标章节。';return;
 }
 pushArrangeHistory();
 if(action!=='reference'&&source)source.notes=source.notes.filter(item=>item!==file);
 if(action!=='remove'){
  if(!target){target={id:freshArrangeId(),title,notes:[]};arrange.chapters.push(target)}
  target.notes.push(file);
  revealArrangeChapter(target,true)
 }
 $('placeDialog').close();
 arrange.status=action==='remove'?'已从「'+source.title+'」移除，原文保留':(action==='reference'?'已引用到「':(source?'已移动到「':'已放入「'))+target.title+'」';
 markArrangeDirty(false);renderArrange();
 const moved=[...$('arrangeWorkspace').querySelectorAll('.arrange-note:not([hidden])')].find(row=>!row.closest('[hidden]')&&row.dataset.file===file&&((action==='remove')||row.closest('.arrange-chapter')?.dataset.chapterId===target.id));
 (moved?.querySelector('[data-action=note-place]')||$('arrangeFind')).focus({preventScroll:true});
}
$('arrangeFind').addEventListener('input',()=>{arrangeRevealId='';filterArrangeRows()});
$('arrangeFindClear').addEventListener('click',()=>{$('arrangeFind').value='';arrangeRevealId='';filterArrangeRows();$('arrangeFind').focus()});
$('placeFind').addEventListener('input',renderPlacementTargets);
$('placeFind').addEventListener('keydown',event=>{
 if(event.key==='Enter'&&$('placeTargets').querySelectorAll('button').length===1){event.preventDefault();$('placeTargets').querySelector('button').click();$('placeMove').focus()}
});
$('placeTargets').addEventListener('click',event=>{
 const button=event.target.closest('[data-place-target]');if(!button||!placement)return;
 placement.targetId=button.dataset.placeTarget;$('placeNew').value='';
 for(const option of $('placeTargets').querySelectorAll('button'))option.setAttribute('aria-pressed',String(option===button));
 $('placeMessage').textContent='';updatePlacementButtons();
});
$('placeNew').addEventListener('input',()=>{
 if($('placeNew').value.trim()){placement.targetId='';for(const option of $('placeTargets').querySelectorAll('button'))option.setAttribute('aria-pressed','false')}
 $('placeMessage').textContent='';updatePlacementButtons();
});
$('placeCancel').onclick=()=>$('placeDialog').close();
$('placeDialog').addEventListener('close',()=>{placement=null});
$('placeMove').onclick=()=>applyPlacement('move');
$('placeReference').onclick=()=>applyPlacement('reference');
$('placeRemove').onclick=()=>applyPlacement('remove');
function onArrangeInput(event){
 const input=event.target.closest?.('.arrange-title')
 if(!input)return
 const chapter=arrangeChapter(input.dataset.chapterId)
 if(!chapter)return
 const old=chapterPath(chapter.title),next=chapterPath(input.value)
 if(next){
  if(old!==next&&arrange.chapters.some(c=>c.id!==chapter.id&&chapterPath(c.title)===next)){arrange.status='已存在同名章节，请换个名字。';updateArrangeControls();return}
  if(old!==next&&input.dataset.renameHistory==='0'){pushArrangeHistory();input.dataset.renameHistory='1'}
  for(const child of arrange.chapters)if(child.id!==chapter.id&&isChildPath(child.title,old))child.title=next+chapterPath(child.title).slice(old.length)
  chapter.title=next
 }
 const label=chapter.title||'未命名章节'
 for(const option of $('arrangeMain').querySelectorAll('select[data-role="move"] option')){
  if(option.value===chapter.id)option.textContent=label
 }
 markArrangeDirty()
}
$('modeSwitch').addEventListener('click',()=>{if(window.bfSlide)window.bfSlide(toggleArrangement,mode==='arrange'?-1:1);else toggleArrangement();})
$('arrangeMain').addEventListener('click',onArrangeClick)
$('arrangeMain').addEventListener('input',onArrangeInput)
$('arrangeMain').addEventListener('change',event=>{if(event.target.matches('.arrange-title'))renderArrange()})
$('arrangeMain').addEventListener('keydown',event=>{
 const input=event.target.closest?.('.arrange-title');if(!input)return
 if(event.key==='F2'){event.preventDefault();beginArrangeRename(input)}
 else if(input.readOnly&&(event.key==='Enter'||event.key===' ')){event.preventDefault();toggleArrangeFold(input.closest('.arrange-chapter'))}
 else if(!input.readOnly&&event.key==='Enter'){event.preventDefault();input.blur()}
})
$('arrangeMain').addEventListener('focusout',event=>{const input=event.target.closest?.('.arrange-title');if(input&&!input.readOnly){input.readOnly=true;input.setAttribute('aria-label','章节标题，按 Enter 展开或收起，F2 重命名')}})
window.addEventListener('beforeunload',event=>{
 if(failed||arrange.dirty){event.preventDefault();event.returnValue=''}
})
let current
try{
 current=JSON.parse(localStorage.getItem(prefix+localStorage.getItem('bf.current')))
 if(!current&&!entries().length&&!localStorage.getItem('bf.migrated')){const old=JSON.parse(localStorage.getItem('bufault.writer.v1'));if(old&&safe(old.file))current={...old,id:id()}}
}catch{}
const legacy=current&&!current.deleted&&!storedNote(current.id)
function storedNote(key){try{return localStorage.getItem(prefix+key)}catch{return null}}
show(current?.deleted?null:current,{import:!!legacy})
if(legacy&&!failed)try{localStorage.setItem('bf.migrated','1')}catch{}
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
 $('auth').textContent='已连接';status(note.conflicted?'有版本冲突 · 自动备份已暂停，点存到私有仓库另存':'已连接 GitHub（本机已记住）')
 try{ if(mode==='arrange')await loadArrange();else {await openPendingEdit();queueBackup();refreshDraft()} }catch(e){status(e.message)}
}
let deskModeTimer
function requestDeskMode(next){
 clearTimeout(deskModeTimer)
 const retry=()=>{
  const blocker=$('box').open&&$('settings').hidden
  if(busy||blocker||$('placeDialog').open||$('chapterMoveDialog').open||$('chapterNumberDialog').open||$('importDialog').open){
   status('当前操作完成后自动切换到'+(next==='arrange'?'编排':'写作'))
   deskModeTimer=setTimeout(retry,250);return
  }
  if(mode!==next){
   setMode(next)
   if(next==='arrange'&&!arrange.loaded&&!arrange.loading&&!arrange.error)loadArrange()
  }else notifyDesk('mode',mode)
 }
 retry()
}
if(embedded){
 document.querySelector('header a').onclick=e=>{e.preventDefault();notifyDesk('read')}
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin)return
  const {kind,action,file,value}=e.data||{}
  if(kind==='palette'){document.body.dataset.theme=value==='light'?'light':'dark';return}
  if(kind!=='command')return
  if(action==='arrange'||action==='write'){requestDeskMode(action);return}
  clearTimeout(deskModeTimer)
  if(busy||$('box').open||$('placeDialog').open||$('chapterMoveDialog').open||$('chapterNumberDialog').open||$('importDialog').open){status('请先完成当前操作');return}
  if(mode==='arrange'){toggleArrangement();if(mode==='arrange')return}
  if(action==='new')$('new').click()
  if((action==='edit'||action==='delete')&&safe(file)&&save()){
   pendingEdit=file;pendingDelete=action==='delete'
   if(token)run(openPendingEdit)()
   else auth()
  }
 })
}
if(embedded||location.pathname!=='/write/')run(restoreConnection)().finally(()=>notifyDesk('ready'))
