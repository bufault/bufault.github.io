hexo.extend.injector.register('head_end','<link rel="stylesheet" href="/bufault-reading.css">')

hexo.extend.filter.register('after_render:html', (html, data) => {
  if (!html.includes('class="post-page-container')) return html
  const normalize = value => String(value || '').replace(/index\.html$/,'').replace(/^\/+|\/+$/g,'')
  const current = normalize(data?.path)
  const post = hexo.locals.get('posts').toArray().find(p => normalize(p.path) === current)
  const study = (post?.categories?.toArray?.() || []).some(c => ['知识点笔记','错题记录','阶段总结'].includes(c.name))
  const link = study ? '<a class="article-index-link" href="/docs/">← 返回学习笔记</a>' : '<a class="article-index-link" href="/archives/">← 返回文章归档</a>'
  return html.replace('<div class="article-content-container">','<div class="article-content-container">'+link)
})
