const groups = [
  ['知识点笔记','book-open','用自己的话讲清一个知识点'],
  ['错题记录','bug','留下出错的原因和复测结果'],
  ['阶段总结','flag','回看这一阶段，定下下一步']
]
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function knowledgeHref(post) {
  const file = String(post.source || '').replaceAll('\\\\','/').replace(/^_posts\//,'')
  const chapters = hexo.locals.get('data')?.['docs-outline']?.chapters || []
  if (chapters.some(chapter => Array.isArray(chapter.notes) && chapter.notes.includes(file))) {
    const anchor = 'note-' + require('node:crypto').createHash('sha1').update(file).digest('hex').slice(0,10)
    return hexo.config.root + 'docs/#' + anchor
  }
  // A not-yet-arranged public note retains its original URL.
  return hexo.config.root + post.path
}
const studyVersion = require('node:crypto').createHash('sha1').update(require('node:fs').readFileSync(require('node:path').join(hexo.base_dir, 'source/study.js'))).digest('hex').slice(0, 8)
hexo.extend.injector.register('head_end',`<link rel="stylesheet" href="/study.css"><script src="/study.js?v=${studyVersion}" defer></script>`)
hexo.extend.filter.register('after_render:html', html => {
  const marker = '<div id="study-index"></div>'
  if (!html.includes(marker)) return html
  const posts = hexo.locals.get('posts').sort('date', -1).toArray().filter(p=>p.published!==false && !p.hidden && !p.password && p.date.valueOf()<=Date.now())
  const blocks = groups.map(([name,icon,help])=>{
    const rows = posts.filter(p=>p.categories.toArray().some(c=>c.name===name)).map(p=>{
      const tags=p.tags.toArray().map(t=>'<span>#'+esc(t.name)+'</span>').join(' ')
      return '<a class="study-row" href="'+esc(knowledgeHref(p))+'"><time>'+p.date.format('YYYY-MM-DD')+'</time><strong>'+esc(p.title)+'</strong><div>'+tags+'</div></a>'
    })
    return '<details open><summary><i aria-hidden="true" class="fa-solid fa-'+icon+'"></i><b>'+name+'</b><small>'+rows.length+' 篇</small></summary>'+ (rows.join('') || '<div class="study-empty">'+help+' · 暂无笔记</div>')+'</details>'
  })
  return html.replace(marker,()=>'<div id="study-index"><a href="/write/" data-no-swup style="display:inline-block;background:#294661;color:white;padding:10px 20px;border-radius:12px;text-decoration:none">＋ 写笔记</a><a href="/docs/" data-no-swup style="margin-left:18px">文档阅读 →</a><div class="study-tools"><input type="search" placeholder="搜索标题或标签" aria-label="搜索标题或标签"><button type="button">全部收起</button></div><div role="status" hidden>没有匹配的笔记，试试其他关键词。</div>'+blocks.join('')+'<a class="study-all" href="/archives/">查看全部文章归档 →</a></div>')
})
