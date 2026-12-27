const fs=require('fs'),path=require('path'),esbuild=require('esbuild'),crypto=require('node:crypto')
hexo.extend.generator.register('mobile-writer',function(){
 const read=file=>fs.readFileSync(path.join(hexo.base_dir,file),'utf8')
 const templates=['note','mistake','review'].map(k=>read('scaffolds/'+k+'.md').split(/^---\s*$/m).pop().trim())
 const js=esbuild.buildSync({stdin:{contents:read('writer/app.js').replace('/*TEMPLATES*/[]',()=>JSON.stringify(templates)),resolveDir:path.join(hexo.base_dir,'writer')},write:false,bundle:true,minify:true,platform:'browser',target:'es2020'}).outputFiles[0].text
 esbuild.stop()
 const css=read('writer/style.css')
 const version=crypto.createHash('sha1').update(js).update(css).digest('hex').slice(0,10)
 const html=read('writer/index.html').replace('href="./style.css"','href="./style.css?v='+version+'"').replace('src="./app.js"','src="./app.js?v='+version+'"')
 return ['index.html','app.js','style.css'].map(file=>({path:'write/'+file,data:file==='app.js'?js:file==='style.css'?css:html}))
})
