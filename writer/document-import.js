// Browser-only document conversion. Never send source documents to an API.
const LIMIT=25*1024*1024, BODY_LIMIT=900000, MAX_PAGES=250;
const bytes=s=>new TextEncoder().encode(s).length;
const filename=(name)=>name.replace(/\.(docx|doc|pdf|md|markdown|txt)$/i,'').trim()||'导入笔记';
function firstHeading(text){
 let fence='';
 for(const line of text.split(/\r?\n/)){
  const mark=line.match(/^\s{0,3}(\x60{3,}|~{3,})/);
  if(mark){if(!fence)fence=mark[1][0];else if(mark[1][0]===fence)fence='';continue}
  if(!fence){const h=line.match(/^#\s+(.+?)\s*#*\s*$/);if(h)return h[1].trim()}
 }
 return ''
}
function detect(data,name,type){
 const ext=(name.match(/\.([^./\\]+)$/)||[])[1]?.toLowerCase(),head=new Uint8Array(data,0,Math.min(1024,data.byteLength));
 const pdf=new TextDecoder('latin1').decode(head).includes('%PDF-');
 const zip=head[0]===80&&head[1]===75&&[3,5,7].includes(head[2]);
 const ole=head[0]===0xd0&&head[1]===0xcf&&head[2]===0x11&&head[3]===0xe0;
 if(ole||ext==='doc')throw Error('旧版 .doc 二进制格式暂不支持。请用 Word 或 WPS 另存为 .docx 再导入。');
 if(pdf)return 'pdf';
 if(zip&&(ext==='docx'||type?.includes('wordprocessingml')))return 'docx';
 if(ext==='pdf'||ext==='docx')throw Error('文件内容与扩展名不一致，或文件已损坏。');
 if(ext==='md'||ext==='markdown'||type==='text/markdown')return 'markdown';
 if(ext==='txt'||type==='text/plain')return 'txt';
 throw Error('请选择 .docx、.pdf、.md / .markdown 或 .txt 文档。')
}
function decodeText(buffer){
 const x=new Uint8Array(buffer),decode=(enc)=>new TextDecoder(enc,{fatal:true}).decode(x);
 if(x[0]===255&&x[1]===254)return {text:decode('utf-16le'),encoding:'UTF-16 LE'};
 if(x[0]===254&&x[1]===255)return {text:decode('utf-16be'),encoding:'UTF-16 BE'};
 // UTF-16 without BOM: identify the regular zero-byte pattern in Latin text.
 if(x.byteLength>6){
  const length=Math.min(x.byteLength,512),pairs=Math.floor(length/2);
  let even=0,odd=0;
  for(let i=0;i<pairs;i++){if(x[i*2]===0)even++;if(x[i*2+1]===0)odd++}
  if(odd>pairs*.4&&even<pairs*.08)return {text:decode('utf-16le'),encoding:'UTF-16 LE'};
  if(even>pairs*.4&&odd<pairs*.08)return {text:decode('utf-16be'),encoding:'UTF-16 BE'}
 }
 try{return {text:decode('utf-8'),encoding:'UTF-8'}}catch{}
 try{return {text:decode('gb18030'),encoding:'GB18030（兼容 GBK/GB2312）'}}catch{}
 throw Error('无法可靠判断文本编码。请另存为 UTF-8 或 UTF-16 后重试。')
}
const escapeText=s=>String(s).replace(/[\\\x60*_[\]<>]/g,'\\$&');
const codeSpan=t=>{const n=Math.max(1,...[...t.matchAll(/\x60+/g)].map(x=>x[0].length+1));const f='\x60'.repeat(n);return f+((t.startsWith('\x60')||t.endsWith('\x60'))?' '+t+' ':t)+f};
const fence=t=>{const n=Math.max(3,...[...t.matchAll(/\x60+/g)].map(x=>x[0].length+1));const f='\x60'.repeat(n);return f+'\n'+t.trimEnd()+'\n'+f};
const rawText=node=>node.textContent||'';
function destination(raw){
 try{const url=new URL(raw);if(!['http:','https:','mailto:'].includes(url.protocol))return '';return url.href.replace(/[()\s]/g,x=>encodeURIComponent(x))}catch{return ''}
}
function htmlToMarkdown(html){
 // A template is inert: parsed HTML is never attached to the page or fetched.
 const template=document.createElement('template');template.innerHTML=html;
 let images=0;
 const inline=n=>{
  if(n.nodeType===3)return escapeText(n.nodeValue);
  if(n.nodeType!==1)return '';
  const tag=n.tagName.toLowerCase(),body=()=>Array.from(n.childNodes,inline).join('');
  switch(tag){
   case 'strong':case 'b':return '**'+body()+'**';
   case 'em':case 'i':return '*'+body()+'*';
   case 's':case 'del':return '~~'+body()+'~~';
   case 'code':return codeSpan(rawText(n));
   case 'a':{const url=destination(n.getAttribute('href'));return url?'['+body()+']('+url+')':body()}
   case 'br':return '  \n';
   case 'img':images++;return '［Word 插图'+(n.getAttribute('alt')?'：'+escapeText(n.getAttribute('alt')):'')+'］';
   case 'script':case 'style':case 'iframe':case 'object':return '';
   default:return body()
  }
 };
 const list=(n,depth=0)=>{
  const ordered=n.tagName==='OL',start=Number(n.getAttribute('start'))||1;
  return Array.from(n.children).filter(x=>x.tagName==='LI').map((li,i)=>{
   const indent=' '.repeat(depth*4),nested=Array.from(li.children).filter(x=>['UL','OL'].includes(x.tagName));
   const main=Array.from(li.childNodes).filter(x=>!nested.includes(x)).map(x=>x.nodeType===1&&x.tagName==='P'?inline(x)+'\n':inline(x)).join('').trim().replace(/\n/g,'\n'+indent+'    ');
   const line=indent+(ordered?(start+i)+'. ':'- ')+main;
   return [line,...nested.map(x=>list(x,depth+1))].join('\n')
  }).join('\n')
 };
 const table=n=>{
  const rows=Array.from(n.querySelectorAll('tr')).map(row=>Array.from(row.children).filter(x=>['TD','TH'].includes(x.tagName)).map(cell=>inline(cell).trim().replace(/\r?\n/g,' / ').replace(/\|/g,'\\|')));
  const width=Math.max(0,...rows.map(r=>r.length));if(!width)return '';
  const line=r=>'| '+[...r,...Array(Math.max(0,width-r.length)).fill('')].join(' | ')+' |';
  return [line(rows[0]),line(Array(width).fill('---')),...rows.slice(1).map(line)].join('\n')
 };
 const block=n=>{
  if(n.nodeType===3)return escapeText(n.nodeValue).trim();
  if(n.nodeType!==1)return '';
  const tag=n.tagName.toLowerCase();
  if(/^h[1-6]$/.test(tag))return '#'.repeat(+tag[1])+' '+Array.from(n.childNodes,inline).join('').trim();
  if(tag==='pre')return fence(rawText(n));
  if(tag==='ul'||tag==='ol')return list(n);
  if(tag==='table')return table(n);
  if(tag==='blockquote')return Array.from(n.childNodes,block).filter(Boolean).join('\n\n').split('\n').map(x=>'> '+x).join('\n');
  if(tag==='hr')return '---';
  return inline(n).trim()
 };
 const body=Array.from(template.content.childNodes,block).filter(Boolean).join('\n\n');
 return {body,images}
}
let wordLibrary;
async function word(){
 if(window.mammoth)return window.mammoth;
 if(!wordLibrary)wordLibrary=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='/write/vendor/mammoth.js';script.onload=()=>window.mammoth?resolve(window.mammoth):reject(Error('Word 解析器未正确加载'));script.onerror=()=>reject(Error('无法加载 Word 解析器，请刷新后重试'));document.head.append(script)
 }).catch(e=>{wordLibrary=null;throw e});
 return wordLibrary
}
function checkDocxArchive(data){
 const view=new DataView(data),length=data.byteLength;
 if(length<22)throw Error('Word 压缩文档不完整。');
 let end=-1;
 for(let i=length-22;i>=Math.max(0,length-65557);i--)if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===length){end=i;break}
 if(end<0)throw Error('无法读取 Word 文档压缩目录，文件可能损坏。');
 const count=view.getUint16(end+10,true),start=view.getUint32(end+16,true),size=view.getUint32(end+12,true);
 if(count===0xffff||start===0xffffffff||size===0xffffffff||count>2500||start+size>end)throw Error('Word 压缩目录过大或格式异常，请另存为普通 .docx。');
 let cursor=start,total=0,documentFound=false;
 for(let i=0;i<count;i++){
  if(cursor+46>start+size||view.getUint32(cursor,true)!==0x02014b50)throw Error('Word 压缩目录异常。');
  const flags=view.getUint16(cursor+8,true),unpacked=view.getUint32(cursor+24,true),nameLen=view.getUint16(cursor+28,true),extraLen=view.getUint16(cursor+30,true),commentLen=view.getUint16(cursor+32,true);
  if(flags&1)throw Error('Word 文件已加密，请先另存已解锁的 .docx 副本。');
  if(unpacked===0xffffffff||cursor+46+nameLen+extraLen+commentLen>start+size)throw Error('Word 压缩目录异常。');
  total+=unpacked;if(total>100*1024*1024)throw Error('Word 解压后超过 100 MB，请拆分或减少附件后导入。');
  const name=new TextDecoder().decode(new Uint8Array(data,cursor+46,nameLen));if(name==='word/document.xml')documentFound=true;
  cursor+=46+nameLen+extraLen+commentLen
 }
 if(!documentFound)throw Error('文件不是有效的 .docx 文档。')
}
async function convertWord(data){
 checkDocxArchive(data);
 const mammoth=await word();
 const result=await mammoth.convertToHtml({arrayBuffer:data},{
  externalFileAccess:false,
  styleMap:["p[style-name='Code'] => pre:separator('\\n')","p[style-name='Code Block'] => pre:separator('\\n')","p[style-name='Source Code'] => pre:separator('\\n')","p[style-name='代码'] => pre:separator('\\n')","p[style-name='代码块'] => pre:separator('\\n')","r[style-name='Code'] => code","r[style-name='代码'] => code"],
  convertImage:mammoth.images.imgElement(()=>Promise.resolve({src:''}))
 });
 const {body,images}=htmlToMarkdown(result.value);
 const warnings=[];
 if(images)warnings.push('Word 内嵌图片 '+images+' 张已保留文字占位，需在编辑器中补插原图。');
 if(result.messages?.length)warnings.push('Word 含部分复杂格式；已转换可识别的标题、段落、列表及表格，请核对预览。');
 return {body,warnings}
}
function pageText(items){
 const lines=[];let line='',last=null;
 const flush=()=>{if(line.trim())lines.push({text:line.trimEnd(),height:last?.height||12,y:last?.y});line='';last=null};
 for(const item of items){
  if(typeof item.str!=='string')continue;
  const y=item.transform?.[5]??0,x=item.transform?.[4]??0,h=Math.abs(item.height||item.transform?.[3]||12);
  if(last&&Math.abs(y-last.y)>Math.max(3,Math.min(h,last.height)*.65))flush();
  if(last&&line&&!/\s$/.test(line)&&! /^\s/.test(item.str)){
   const gap=x-last.end;
   if(gap>Math.max(1,h*.12)&&(!/[\u3400-\u9fff]$/.test(line)||!/^[\u3400-\u9fff]/.test(item.str)||gap>h*.45))line+=' '
  }
  line+=item.str;last={y,height:h,end:x+(item.width||0)};
  if(item.hasEOL)flush()
 }
 flush();
 const heights=lines.map(l=>l.height).sort((a,b)=>a-b),median=heights[Math.floor((heights.length-1)/2)]||12;
 const out=[];
 for(let i=0;i<lines.length;i++){
  const l=lines[i],prev=lines[i-1],heading=l.height>median*1.35&&l.text.length<100;
  if(heading){if(out.at(-1)!=='')out.push('');out.push('## '+escapeText(l.text),'');continue}
  if(prev&&Math.abs(l.y-prev.y)>median*1.7&&out.at(-1)!=='')out.push('');
  out.push(escapeText(l.text))
 }
 return out.join('\n').trim()
}
async function convertPdf(data,progress){
 const pdf=await import('/write/vendor/pdf.mjs');
 pdf.GlobalWorkerOptions.workerSrc='/write/vendor/pdf.worker.mjs';
 const loading=pdf.getDocument({data:new Uint8Array(data),isEvalSupported:false,disableFontFace:true,useSystemFonts:false,enableXfa:false,useWasm:false,cMapUrl:'/write/vendor/cmaps/',cMapPacked:true,standardFontDataUrl:'/write/vendor/standard_fonts/'});
 let doc;
 try{
  doc=await loading.promise;
  if(doc.numPages>MAX_PAGES)throw Error('PDF 超过 '+MAX_PAGES+' 页，请先拆分为较小文档再导入（不会截断）。');
  const parts=[],missing=[];let total=0,nonempty=0;
  for(let i=1;i<=doc.numPages;i++){
   progress?.('正在提取 PDF 第 '+i+' / '+doc.numPages+' 页…');
   const page=await doc.getPage(i),content=await page.getTextContent();
   const text=pageText(content.items);page.cleanup();
   if(text){parts.push(text);nonempty++}else{missing.push(i);parts.push('> 第 '+i+' 页未检测到可选文字。')}
   total+=bytes(parts.at(-1));
   if(total>BODY_LIMIT)throw Error('转换后的文字超过单篇笔记上限，请先拆分 PDF（未截断或保存）。')
  }
  if(!nonempty)throw Error('这个 PDF 未检测到可选文字，可能是扫描件或图片。请先使用 OCR 导出 Word / 文本后再导入。');
  return {body:parts.join('\n\n---\n\n'),warnings:[...(missing.length?['第 '+missing.join('、')+' 页无可提取文字（扫描页需 OCR）。']:[]),'PDF 以文字层为准，复杂排版、公式或插图需要核对。']}
 }catch(e){
  if(e?.name==='PasswordException')throw Error('PDF 有密码保护，请先取得允许并导出已解锁的副本再导入。');
  throw e
 }finally{await loading.destroy().catch(()=>{})}
}
export async function convertDocument(file,progress){
 if(!file?.size||file.size>LIMIT)throw Error('请选择非空、25 MB 以内的单个文档。较大文档请先拆分（不会截断）。');
 progress?.('正在识别文件格式…');
 const data=await file.arrayBuffer(),format=detect(data,file.name,file.type);let converted;
 if(format==='markdown'||format==='txt'){
  const {text,encoding}=decodeText(data);
  if(text.includes('\0'))throw Error('此文件包含二进制字符，不是可读取的文本。');
  converted={body:text.replace(/^\uFEFF/,''),warnings:encoding==='UTF-8'?[]:['已自动识别 '+encoding+' 编码。']}
 }else if(format==='docx'){progress?.('正在转换 Word 结构…');converted=await convertWord(data)}
 else converted=await convertPdf(data,progress);
 if(!converted.body?.trim())throw Error('没有提取到可编辑内容。');
 if(bytes(converted.body)>BODY_LIMIT)throw Error('转换后的正文超过单篇笔记上限（约 0.9 MB 原文），请拆分后重新导入；内容未截断或保存。');
 const heading=firstHeading(converted.body);if(heading.length>4096)converted.warnings.push('首个标题过长，已采用文件名作为笔记标题，正文完整保留。');const title=heading&&heading.length<=4096?heading:filename(file.name);
 return {...converted,format,title,byteLength:bytes(converted.body),lines:converted.body.split(/\r?\n/).length}
}
