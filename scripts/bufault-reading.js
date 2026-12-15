hexo.extend.injector.register('head_end','<link rel="stylesheet" href="/bufault-reading.css">')

hexo.extend.filter.register('after_render:html', html => {
  if (!html.includes('class="post-page-container')) return html
  return html.replace('<div class="article-content-container">','<div class="article-content-container"><a class="article-index-link" href="/archives/">← 返回文章归档</a>')
})
