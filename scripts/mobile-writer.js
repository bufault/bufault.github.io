const fs = require('fs')
const path = require('path')
hexo.extend.generator.register('mobile-writer', function () {
  const read = file => fs.readFileSync(path.join(hexo.base_dir,file),'utf8')
  const templates = ['note','mistake','review'].map(k=>read('scaffolds/'+k+'.md').split(/^---\s*$/m).pop().trim())
  return ['index.html','app.js','style.css'].map(file=>({
    path:'write/'+file,
    data:read('writer/'+file).replace('/*TEMPLATES*/[]',()=>JSON.stringify(templates))
  }))
})
