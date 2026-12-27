const fs=require('fs'),path=require('path'),esbuild=require('esbuild'),crypto=require('node:crypto')
hexo.extend.generator.register('mobile-writer',function(){
 const read=file=>fs.readFileSync(path.join(hexo.base_dir,file),'utf8')
 const templates=['note','mistake','review'].map(k=>read('scaffolds/'+k+'.md').split(/^---\s*$/m).pop().trim())
 const js=esbuild.buildSync({stdin:{contents:read('writer/app.js').replace('/*TEMPLATES*/[]',()=>JSON.stringify(templates)),resolveDir:path.join(hexo.base_dir,'writer')},write:false,bundle:true,minify:true,platform:'browser',target:'es2020',external:['/write/vendor/pdf.mjs']}).outputFiles[0].text
 esbuild.stop()
 const css=read('writer/style.css')
 const version=crypto.createHash('sha1').update(js).update(css).digest('hex').slice(0,10)
 const html=read('writer/index.html').replace('href="./style.css"','href="./style.css?v='+version+'"').replace('src="./app.js"','src="./app.js?v='+version+'"')
 const routes=['index.html','app.js','style.css'].map(file=>({path:'write/'+file,data:file==='app.js'?js:file==='style.css'?css:html}))
 // Fixed-version dependencies are distributed from this origin, loaded only on import.
 const vendor=(name,relative)=>routes.push({path:'write/vendor/'+name,data:()=>fs.createReadStream(path.join(hexo.base_dir,'node_modules',relative))})
 vendor('mammoth.js','mammoth/mammoth.browser.min.js')
 vendor('mammoth-LICENSE.txt','mammoth/LICENSE')
 vendor('pdf.mjs','pdfjs-dist/legacy/build/pdf.min.mjs')
 vendor('pdf.worker.mjs','pdfjs-dist/legacy/build/pdf.worker.min.mjs')
 vendor('pdfjs-LICENSE.txt','pdfjs-dist/LICENSE')
 for(const folder of ['cmaps','standard_fonts'])for(const entry of fs.readdirSync(path.join(hexo.base_dir,'node_modules','pdfjs-dist',folder),{withFileTypes:true}))if(entry.isFile())vendor(folder+'/'+entry.name,'pdfjs-dist/'+folder+'/'+entry.name)
 return routes
})
