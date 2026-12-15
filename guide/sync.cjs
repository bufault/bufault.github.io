const fs=require('node:fs'),path=require('node:path'),yaml=require('js-yaml')
const out='guide/generated'
fs.mkdirSync(out,{recursive:true})
for(const name of fs.readdirSync(out)) if(/^p-[a-f0-9]{16}\.md$/.test(name))fs.unlinkSync(out+'/'+name)
const groups=['知识点笔记','错题记录','阶段总结']
const tree=new Map()
const items=[]
for(const name of fs.readdirSync('source/_posts',{recursive:true})){
 if(!/\.md$/i.test(name))continue
 const raw=fs.readFileSync(path.join('source/_posts',name),'utf8').replace(/^\uFEFF/,'')
 const m=raw.match(/^---\r?\n([\s\S]*?)\r?\n---\s*(?:\n|$)/)
 if(!m)continue
 const p=yaml.load(m[1],{schema:yaml.JSON_SCHEMA})||{}
 const type=groups.find(g=>[p.categories].flat(Infinity).includes(g))
 if(!type||p.hidden||p.password||p.published===false||p.docs===false||Date.parse(p.date)>Date.now())continue
 const topic=String(p.subject||[p.tags].flat().filter(Boolean)[0]||'综合')
 const title=String(p.title||path.parse(name).name).replace(/[\r\n]/g,' ')
 const id='p-'+require('node:crypto').createHash('sha256').update(name.replaceAll('\\','/')).digest('hex').slice(0,16)
 const link='/generated/'+id
 const text=title.replace(/[<>]/g,c=>c==='<'?'＜':'＞')
 const header=JSON.stringify({title:text,description:topic+' · '+type})
 fs.writeFileSync(out+'/'+id+'.md','---\n'+header+'\n---\n\n# '+text+'\n\n'+raw.slice(m[0].length).replaceAll('<!-- more -->','').replaceAll('<!--more-->',''))
 if(!tree.has(topic))tree.set(topic,[])
 const entry={text,link,type,topic,date:String(p.date||''),order:Number(p.order??9999)}
 tree.get(topic).push(entry);items.push(entry)
}
const sidebar=[{text:'学习手册',items:[{text:'笔记总览',link:'/'},{text:'写作与归档',link:'/writing'}]}]
for(const [topic,notes] of [...tree].sort(([a],[b])=>a.localeCompare(b,'zh'))){
 sidebar.push({text:topic,collapsed:false,items:groups.map(type=>({text:type,collapsed:false,items:notes.filter(n=>n.type===type).sort((a,b)=>a.order-b.order||a.date.localeCompare(b.date)).map(({text,link})=>({text,link}))})).filter(x=>x.items.length)})
}
fs.writeFileSync(out+'/data.json',JSON.stringify({sidebar,groups,items:items.sort((a,b)=>b.date.localeCompare(a.date))}))

