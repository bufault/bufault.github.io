'use strict'

// One numbering model for the reader and arrangement preview. These are
// presentation-only values: titles, note references and IDs are never changed.
const schemes=['mixed','decimal','local','manual']
const normalizeScheme=value=>schemes.includes(value)?value:'mixed'
const digits='零一二三四五六七八九'
function chineseNumber(n){
 if(!Number.isInteger(n)||n<1||n>9999)return String(n)
 const units=['','十','百','千'];let out='',zero=false
 for(let i=3;i>=0;i--){
  const d=Math.floor(n/10**i)%10
  if(d){if(zero&&out)out+='零';out+=(i===1&&d===1&&!out?'':digits[d])+units[i];zero=false}
  else if(out)zero=true
 }
 return out
}
function fromChinese(s){
 let total=0,digit=0
 for(const c of s){
  if(c==='〇'||c==='零'){digit=0;continue}
  if(c==='两'){digit=2;continue}
  if(digits.includes(c)){digit=digits.indexOf(c);continue}
  const unit={十:10,百:100,千:1000}[c]
  if(!unit)return null
  total+=(digit||1)*unit;digit=0
 }
 total+=digit
 return total>0&&total<=9999?total:null
}
const validParts=parts=>parts.length>0&&parts.length<=12&&parts.every(n=>Number.isInteger(n)&&n>=1&&n<=9999)
function bareNumber(value){
 const raw=String(value??'').trim().normalize('NFKC')
 let m=raw.match(/^(\d+(?:\.\d+)*)(?:[、.:：)）])?$/u)
 if(m){const parts=m[1].split('.').map(Number);return validParts(parts)?{parts,absolute:parts.length>1}:null}
 m=raw.match(/^(?:第\s*)?([零〇一二两三四五六七八九十百千]+)(?:[章节篇、.:：)）])?$/u)
 if(m){const n=fromChinese(m[1]);return n?{parts:[n],absolute:false}:null}
 return null
}
function titleNumber(value){
 const raw=String(value??'').trim().normalize('NFKC')
 let m=raw.match(/^(\d+(?:\.\d+)+)(?:[\s、.:：)）]+|(?=[\u3400-\u9fff]))/u)
 if(m)return bareNumber(m[1])
 m=raw.match(/^(\d{1,3})(?:[、.:：)）]\s*|\s+)/u)
 if(m)return bareNumber(m[1])
 m=raw.match(/^([零〇一二两三四五六七八九十百千]+)[、.:：]\s*/u)
 if(m)return bareNumber(m[1])
 m=raw.match(/^第\s*([零〇一二两三四五六七八九十百千\d]+)\s*[章节篇]/u)
 return m?bareNumber(m[1]):null
}
function joinPrefix(prefix,title){return prefix?prefix+(prefix.endsWith('、')?'':' ')+title:title}
const samePrefix=(path,parent)=>path.length===parent.length+1&&parent.every((n,i)=>path[i]===n)
function explicitIndex(exp,parent){
 if(!exp)return null
 return !exp.absolute?exp.parts[0]:samePrefix(exp.parts,parent)?exp.parts.at(-1):null
}
function prefixFor(scheme,path){
 if(scheme==='manual')return ''
 if(scheme==='mixed'&&path.length===1)return chineseNumber(path[0])+'、'
 if(scheme==='local')return path.at(-1)+'.'
 return path.join('.')+(path.length===1?'.':'')
}
function formatChapterNumbers(chapters,scheme='mixed'){
 scheme=normalizeScheme(scheme)
 const root={children:new Map(),chapters:[]}, result=new Map()
 for(const chapter of chapters){
  const parts=String(chapter.title||'未命名章节').split('/').map(s=>s.trim()).filter(Boolean)
  if(!parts.length)parts.push('未命名章节')
  let node=root
  for(const name of parts){
   if(!node.children.has(name))node.children.set(name,{name,children:new Map(),chapters:[]})
   node=node.children.get(name)
  }
  node.chapters.push(chapter)
 }
 function visit(node,parentPath,trail){
  const items=[]
  for(const c of node.chapters)for(const note of c.notes||[])items.push({kind:'note',chapter:c,title:String(note.title??note.file??note),note})
  for(const child of node.children.values())items.push({kind:'chapter',node:child,title:child.name,custom:child.chapters[0]?.numberOverride})
  for(const item of items){
   item.manual=titleNumber(item.title)
   const custom=typeof item.custom==='string'?item.custom.trim():undefined
   item.custom=custom
   item.explicit=item.manual||((custom!==undefined&&custom!=='')?bareNumber(custom):null)
  }
  const reserved=new Set(items.map(i=>explicitIndex(i.explicit,parentPath)).filter(n=>n!==null))
  let next=1
  for(const item of items){
   const local=explicitIndex(item.explicit,parentPath)
   let path
   if(item.explicit){path=item.explicit.absolute?item.explicit.parts:[...parentPath,item.explicit.parts[0]];if(local!==null)next=Math.max(next,local+1)}
   else{while(reserved.has(next))next++;path=[...parentPath,next++]}
   const override=item.custom!==undefined&&item.custom!==''&&bareNumber(item.custom)?item.custom:null
   const prefix=item.manual?'':item.custom===''?'':override??prefixFor(scheme,path)
   const label=joinPrefix(prefix,item.title)
   const presentation={prefix,label,path,manual:!!item.manual,explicit:!!item.explicit}
   if(item.kind==='note'){
    result.get(item.chapter.id).notes.set(item.note.file??item.note,presentation)
    continue
   }
   const child=item.node, lineage=[...trail,{name:child.name,label}]
   for(const c of child.chapters)result.set(c.id,{...presentation,lineage,displayPath:lineage.map(p=>p.label).join(' / '),notes:new Map()})
   visit(child,path,lineage)
  }
 }
 visit(root,[],[])
 return result
}
module.exports={schemes,normalizeScheme,bareNumber,titleNumber,formatChapterNumbers}
