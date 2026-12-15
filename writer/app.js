const templates=/*TEMPLATES*/[]
const el=id=>document.getElementById(id)
const fields=['title','tags','kind','body','subject']
const key='bufault.writer.v1'
let file='note-'+Date.now()+'.md'
try{
 const old=JSON.parse(localStorage.getItem(key))
 if(old){
   for(const id of fields)el(id).value=old[id]??''
   file=old.file
   el('status').textContent='已恢复本机草稿'
 }
}catch{el('status').textContent='无法读取草稿，请及时复制'}
function link(){
 el('name').textContent=file
 el('open').href='https://github.com/bufault/bufault.github.io/new/main/source/_posts?filename='+encodeURIComponent(file)
}
link()
function save(){
 el('publish').open=false
 el('manual').parentElement.hidden=true
 try{
   const data={file}
   for(const id of fields)data[id]=el(id).value
   localStorage.setItem(key,JSON.stringify(data))
   el('status').textContent='草稿已存到本机'
 }catch{el('status').textContent='保存失败，请复制备份'}
}
for(const id of fields)el(id).oninput=save
const bodyField=el('body')
function insert(s){
 bodyField.setRangeText(s,bodyField.selectionStart,bodyField.selectionEnd,'end')
 bodyField.focus()
 save()
}
el('tpl').onclick=()=>{
 const end=bodyField.value.length
 bodyField.setSelectionRange(end,end)
 insert((end?'\n\n':'')+templates[el('kind').selectedIndex]+'\n\n')
}
el('heading').onclick=()=>insert('\n## '+bodyField.value.slice(bodyField.selectionStart,bodyField.selectionEnd))
el('code').onclick=()=>{
 const selected=bodyField.value.slice(bodyField.selectionStart,bodyField.selectionEnd)
 insert('\n~~~java\n'+selected+'\n~~~\n')
 if(!selected){const i=bodyField.selectionStart-5;bodyField.setSelectionRange(i,i)}
}
el('clear').onclick=()=>{
 if(!confirm('清空当前本机草稿，开始新笔记？请先确认已发布或备份。'))return
 for(const id of fields)el(id).value=''
 el('kind').selectedIndex=0
 file='note-'+Date.now()+'.md'
 link();save();el('title').focus()
}
el('copy').onclick=async()=>{
 const title=el('title').value.trim()
 if(!title||!bodyField.value.trim()){alert('请填写标题和正文');return}
 const tags=el('tags').value.split(/[,，]/).map(t=>t.trim()).filter(Boolean)
 const date=new Date(Date.now()+28800000).toISOString().slice(0,19).replace('T',' ')
 const text=['---','title: '+JSON.stringify(title),'date: '+date,'categories: '+JSON.stringify([el('kind').value]),'subject: '+JSON.stringify(el('subject').value.trim()),'tags: '+JSON.stringify(tags),'thumbnail: /images/hutao-m3m98y.png','---','',bodyField.value].join('\n')
 const manual=el('manual')
 el('publish').open=true
 try{
  await navigator.clipboard.writeText(text)
  el('status').textContent='已复制，尚未发布'
  el('publish').querySelector('summary').textContent='已复制，下一步去 GitHub 提交'
 }catch{
  manual.parentElement.hidden=false
  manual.value=text;manual.focus();manual.select()
  el('publish').querySelector('summary').textContent='请长按下方全文，选中并复制'
 }
 el('publish').scrollIntoView({block:'nearest'})
}
