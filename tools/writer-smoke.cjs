const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const root=fs.mkdtempSync(path.join(process.env.TEMP,'bf-test-'))
fs.cpSync('guide',root+'/guide',{recursive:true})
for(const dir of ['_data','_posts'])fs.mkdirSync(root+'/source/'+dir,{recursive:true})
fs.writeFileSync(root+'/source/_data/docs-outline.yml','chapters:\n  - id: java\n    title: Java / 基础\n    notes: [one.md, two.md]')
for(const title of ['one','two'])fs.writeFileSync(root+'/source/_posts/'+title+'.md','---\ntitle: '+title+'\ncategories: [知识点笔记]\n---\n\ncontent '+title)
require('node:child_process').execFileSync(process.execPath,[path.resolve('guide/build-docs.cjs')],{cwd:root,stdio:'inherit'})
const js=fs.readFileSync('public/write/app.js','utf8')
;(async()=>{
const b=await chromium.launch({channel:'msedge',headless:true})
try{
const p=await b.newPage(),errors=[]
p.setDefaultTimeout(2800)
p.on('pageerror',e=>{errors.push(e);console.error(e.message)})
p.on('dialog',d=>d.accept())
let tree,updates=0,cloud,conflict=false
let imageContent,cloudName,revision=0
const mock=async r=>{
 const u=new URL(r.request().url()),f=u.pathname,method=r.request().method()
 if(u.hostname==='api.github.com'){
 let json={permissions:{push:true},private:true,full_name:'bufault/bufault-drafts'},status=200
 if(f.endsWith('/commits/main'))json={sha:'base',commit:{tree:{sha:'base-tree'}}}
 else if(f.includes('docs-outline'))json={content:btoa('chapters: []'),sha:'outline'}
 else if(f.includes('hello.md'))json={sha:'hello',content:btoa('---\ntitle: Hello\n---\nhello world')}
 else if(f.includes('/contents/source/_posts/'))status=404
 else if(f.includes('/contents/images/')){if(method==='GET'){if(imageContent)json={content:imageContent};else status=404}else imageContent=r.request().postDataJSON().content}
 else if(f.endsWith('/contents/'))json=[{type:'file',name:cloudName,sha:String(revision)}]
 else if(f.includes('/contents/draft-')){
 if(method==='DELETE'){json={};cloudName=''}
 else if(method==='GET')json={content:cloud.content,sha:String(revision)}
 else
 if(conflict)status=409
 else {cloudName=f.split('/').pop();cloud=r.request().postDataJSON();json={content:{sha:String(++revision)}}}
 }
 else if(f.endsWith('/git/trees')){tree=r.request().postDataJSON().tree;json={sha:'tree'}}
 else if(f.includes('/git/refs/')){updates++;json={}}
 else if(f.includes('/git/'))json={sha:'abc'}
 return r.fulfill({json,status,headers:{'access-control-allow-origin':'*'}})
 }
 if(f==='/images/docs-hero.webp')return r.fulfill({path:'public/images/docs-hero.webp'})
 if(f==='/images/avatar.jpg')return r.fulfill({path:'public/images/avatar.jpg'})
 if(f.startsWith('/docs/'))return r.fulfill({path:root+'/public'+(f.endsWith('/')?f+'index.html':f)})
 if(f.endsWith('app.js'))return r.fulfill({body:js,contentType:'application/javascript'})
 if(f.endsWith('style.css'))return r.fulfill({path:'public/write/style.css'})
 if(f.startsWith('/write/'))return r.fulfill({path:'public/write/index.html'})
 return r.abort()
}
await p.route('**/*',mock)
const go=()=>p.goto('https://example.test/write/smoke'),count=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('bf.note.')).length)
await go()
await p.evaluate(()=>localStorage.setItem('bf.pat.1','github_pat_fake'))
await p.goto('https://example.test/write/smoke?edit=hello.md')
await p.waitForFunction(()=>document.querySelector('#title').value==='Hello')
await p.click('#files');assert.equal(await count(),0);await p.click('#close')
await p.click('#new');assert.equal(await count(),0)
await p.fill('#title','Java');await p.fill('#body','## intro\nmy code')
await p.click('[data-tab=outline]');await p.click('#shelfList button')
assert.equal(await p.evaluate(()=>document.querySelector('#body').selectionEnd),8)
await p.click('#focusMode');assert.ok(await p.isHidden('#shelf'));await p.keyboard.press('Escape')
await p.click('[data-tab=all]');await p.fill('#lookup','my code');assert.equal(await p.locator('#shelfList button').count(),1)
await p.fill('#lookup','')

await p.click('#files');await p.click('.remove');await p.click('#trash');await p.click('.item button:first-child');await p.click('.item button:first-child')
assert.equal(await p.inputValue('#body'),'## intro\nmy code')
await p.setInputFiles('#pick',{name:'pic.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')})
await p.waitForFunction(()=>document.querySelector('#body').value.includes('.webp'))
const download=p.waitForEvent('download')
await p.click('#download')
const file=await download
assert.match(fs.readFileSync(await file.path(),'utf8'),/data:image\/webp;base64,/)
if(process.env.BF_VIEW)await p.screenshot({animations:'disabled',path:root+'/desktop.png'});console.log(root);await p.clock.install();await p.check('#auto');await p.clock.fastForward(12500);await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('已同步'));await p.uncheck('#auto')
assert.ok(cloud);const firstCloud=cloud
const phone=await b.newPage({viewport:{width:375,height:800},isMobile:true,hasTouch:true})
phone.setDefaultTimeout(3500)
phone.on('pageerror',e=>errors.push(e))
await phone.route('**/*',mock)
await phone.goto('https://example.test/write/smoke')
await phone.evaluate(()=>localStorage.setItem('bf.pat.1','github_pat_fake'))
await phone.reload()
await phone.click('#files');await phone.click('#remote');await phone.click('#list .item button:first-child')
await phone.waitForSelector('#box',{state:'hidden'});assert.equal(await phone.inputValue('#body'),await p.inputValue('#body'));if(process.env.BF_VIEW)await phone.screenshot({path:root+'/phone.png'})
await phone.waitForFunction(()=>document.querySelector('#view img')?.naturalWidth===1)
await phone.fill('#body','phone update')
await phone.click('#cloud')
await phone.waitForFunction(()=>document.querySelector('#status').textContent.includes('已同步'))
await p.check('#auto')
await p.evaluate(()=>window.dispatchEvent(new Event('focus')))
await p.waitForFunction(()=>document.querySelector('#body').value==='phone update')
await p.uncheck('#auto')
await p.fill('#body',JSON.parse(Buffer.from(firstCloud.content,'base64')).body)
await phone.click('#new');await phone.check('#auto')
await phone.context().setOffline(true)
await phone.fill('#title','offline queue');await phone.fill('#body','draft A')
await phone.click('#new');await phone.fill('#body','draft B')
await phone.context().setOffline(false)
await phone.evaluate(()=>window.dispatchEvent(new Event('online')))
await phone.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('bf.note.')&&JSON.parse(localStorage[k]).body==='draft A'&&JSON.parse(localStorage[k]).pending===false))
assert.equal(await phone.inputValue('#body'),'draft B')
phone.on('dialog',d=>d.accept())
await phone.click('#files');await phone.click('#remote')
await phone.getByText('offline queue ·',{exact:false}).first().waitFor()
await phone.click('#list .remove')
await phone.waitForFunction(()=>document.querySelector('#msg').textContent.includes('暂无私有'))
await phone.click('#trash')
await phone.getByText('恢复 · 私有草稿 · offline queue',{exact:false}).waitFor()
await phone.close()
console.log('PASS separate phone context, attachment download, remote edit, offline queue')
await p.click('#publish');await p.click('#confirmPublish')
await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('已提交'))
console.log(tree.map(t=>t.path));assert.equal(tree.length,3);assert.equal(updates,1)
conflict=true
await p.fill('#body','keep me');await p.click('#cloud');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('停止同步'))
await p.reload();assert.equal(await p.inputValue('#body'),'keep me')
await p.waitForFunction(()=>document.querySelector('#auth').textContent==='已连接');assert.ok((await p.textContent('#status')).includes('冲突'))
await p.setViewportSize({width:375,height:800})
await p.click('#switch');await p.click('#focusMode');assert.ok(await p.isVisible('#body'));await p.click('#focusMode')
for(const width of [320,375,412,768,1100,1440]){
 await p.setViewportSize({width,height:800})
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
}
await p.setViewportSize({width:375,height:800})
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=375))
await p.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error('quota')}})
await p.fill('#body','do not lose this');await p.click('#files');await p.click('#close');await p.click('#new')
assert.equal(await p.inputValue('#body'),'do not lose this')
await p.goto('https://example.test/docs/')
assert.equal(await p.locator('.toc-folder').count(),1);assert.equal(await p.locator('.reading-links a').count(),2)
await p.fill('#searchInput','content two');await p.waitForTimeout(450)
assert.equal(await p.locator('.card:visible').count(),1)
await p.fill('#searchInput','')
await p.waitForTimeout(260)
await p.setViewportSize({width:1366,height:840})
await p.click('.card h3 button')
assert.equal(await p.locator('.card:visible').count(),1)
await p.click('.reading-links a')
assert.equal(await p.locator('#workspaceTabs span').count(),3)
await p.click('#workspaceTabs span:nth-child(2) button:first-child')
await p.click('.card.picked h3 button')
assert.equal(await p.locator('#workspaceTabs span').count(),3)
await p.click('.write-link')
const editor=p.frameLocator('#desk iframe')
await editor.locator('#new').click()
await editor.locator('#title').fill('stay here')
await editor.locator('#body').fill('safe draft')
await p.click('#workspaceTabs .home button')
await p.click('#workspaceTabs .editor button')
assert.equal(await editor.locator('#body').inputValue(),'safe draft')
assert.equal(p.context().pages().filter(x=>!x.url().startsWith('edge://downloads-hub/')).length,1)
await p.click('#themeToggle')
await editor.locator('body[data-theme=light]').waitFor()
await p.click('#themeToggle')
if(process.env.BF_VIEW)await p.screenshot({animations:'disabled',path:root+'/desk.png'})
conflict=false
await editor.locator('#publish').click()
await editor.locator('#confirmPublish').click()
await p.waitForSelector('#publishedPreview')
assert.match(await p.textContent('#publishedPreview'),/safe draft/)
await p.click('#workspaceTabs .home button')
await p.click('.card h3 button')
await p.reload()
assert.equal(await p.locator('.card:visible').count(),1)
await p.setViewportSize({width:375,height:812})
await p.click('#menuBtn')
await p.click('#allSections')
assert.equal(await p.locator('.card:visible').count(),2)
if(process.env.BF_VIEW)await p.screenshot({animations:'disabled',path:root+'/library.png'})
await p.goto('https://example.test/write/')
await p.waitForSelector('#desk iframe')
assert.equal(p.context().pages().filter(x=>!x.url().startsWith('edge://downloads-hub/')).length,1)
assert.equal(await editor.locator('#body').inputValue(),'safe draft')
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
console.log('PASS workspace tabs, retention, mobile drawer, legacy URL')
if(process.env.BF_PREVIEW){
 const preview=process.env.BF_PREVIEW
 fs.mkdirSync(preview,{recursive:true})
 fs.writeFileSync(root+'/source/_data/docs-outline.yml','chapters:\n  - id: java\n    title: Java SE / 面向对象\n    notes: [one.md, two.md]')
 for(const [file,title,body] of [
  ['one','类与对象','## 一个类能创建几个对象？\n\n一个类可以创建多个对象。每个对象都有自己的属性。\n\n~~~java\nPerson a = new Person();\nPerson b = new Person();\na.name = "张三";\nb.name = "李四";\n~~~'],
  ['two','构造方法','创建对象时，可以用构造方法为属性赋初值。']
 ])fs.writeFileSync(root+'/source/_posts/'+file+'.md','---\ntitle: '+title+'\ncategories: [知识点笔记]\n---\n\n'+body)
 require('node:child_process').execFileSync(process.execPath,[path.resolve('guide/build-docs.cjs')],{cwd:root})
 await p.goto('https://example.test/docs/')
 await p.screenshot({animations:'disabled',path:preview+'/mobile.png'})
 await p.setViewportSize({width:1440,height:920})
 await p.click('.write-link')
 await editor.locator('#new').click()
 await editor.locator('#title').fill('如何用一个类创建两个对象？')
 await editor.locator('#tags').fill('Java SE，面向对象')
 await editor.locator('#body').fill('## 一句话理解\n\n**一个类可以创建多个对象。** 每个对象都有自己的属性。\n\n## 代码示例\n\n~~~java\nPerson a = new Person();\nPerson b = new Person();\na.name = "张三";\nb.name = "李四";\n~~~\n\n## 想一想\n\n修改 b 的名字，会影响 a 吗？')
 await editor.locator('#view pre').waitFor()
 await editor.locator('#body').press('Control+Home')
 assert.ok(await editor.locator('#shelf').isHidden())
 await p.screenshot({animations:'disabled',path:preview+'/desktop.png'})
 await p.click('#workspaceTabs .home button')
 await p.screenshot({animations:'disabled',path:preview+'/reader.png'})
}
assert.equal(errors.length,0);console.log('PASS writer, mobile, attachments, atomic release, conflict, docs')
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
