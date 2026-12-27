const fs=require('fs'),path=require('path'),esbuild=require('esbuild')
hexo.extend.generator.register('mobile-writer',function(){
 const read=file=>fs.readFileSync(path.join(hexo.base_dir,file),'utf8')
 const templates=['note','mistake','review'].map(k=>read('scaffolds/'+k+'.md').split(/^---\s*$/m).pop().trim())
 const js=esbuild.buildSync({stdin:{contents:read('writer/app.js').replace('/*TEMPLATES*/[]',()=>JSON.stringify(templates)),resolveDir:path.join(hexo.base_dir,'writer')},write:false,bundle:true,minify:true,platform:'browser',target:'es2020'}).outputFiles[0].text
 esbuild.stop()
 return ['index.html','app.js','style.css'].map(file=>({path:'write/'+file,data:file==='app.js'?js:read('writer/'+file)}))
})
