'use strict'
const fs = require('node:fs')
const path = require('node:path')

hexo.extend.injector.register('head_end','<link rel="stylesheet" href="/editorial.css"><script src="/appearance-boot.js"></script>')
hexo.extend.injector.register('body_end','<script defer src="/appearance.js"></script>')
hexo.extend.injector.register('body_end','<script defer src="/inner-appearance.js"></script>')
hexo.extend.injector.register('body_end','<script defer src="/editorial-reader.js"></script>')

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const plain = html => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()
const snippets = (post, limit) => {
  const summary = post.description || post.excerpt || post.content
  const words = plain(String(summary).replace(/<(figure|pre|table)\b[^>]*>[\s\S]*?<\/\1>/gi, ' '))
  return escape(words.length > limit ? words.slice(0, limit).trimEnd() + '…' : words)
}
const href = post => '/' + String(post.path).replace(/^\/+/, '')
const studyGroups = new Set(['知识点笔记','错题记录','阶段总结'])
const posts = () => hexo.locals.get('posts').sort('-date').toArray().filter(p =>
  !(p.categories?.toArray?.() || []).some(c => studyGroups.has(c.name)) && p.published !== false && p.date?.valueOf() <= Date.now() && /^\d{4}\//.test(p.path || ''))
function configuredSources() {
  const settings = hexo.locals.get('data')?.['home-background'] || {}
  const mediaPath = (raw, allowed) => {
    if (typeof raw !== 'string' || !raw.trim()) return ''
    const parts = raw.trim().replace(/^\//, '').split('/')
    if (!['images', 'media'].includes(parts[0]) || parts.length < 2 ||
      parts.some(part => !part || part.startsWith('.') || /[\\%?#:\x00-\x1f]/.test(part)) ||
      !allowed.test(parts.at(-1))) {
      hexo.log.warn('home-background.yml: specify a local file under /images/ or /media/.')
      return ''
    }
    if (!fs.existsSync(path.join(hexo.source_dir, ...parts))) {
      hexo.log.warn('home-background.yml: configured background file does not exist.')
      return ''
    }
    return '/' + parts.map(encodeURIComponent).join('/')
  }
  const image = mediaPath(settings.image, /\.(jpe?g|png|webp|avif)$/i)
  const video = mediaPath(settings.video, /\.(mp4|webm)$/i)
  return {image,video}
}

hexo.extend.generator.register('bf-appearance-defaults', () => {
 const {image,video}=configuredSources();
 return {path:'appearance-defaults.json',data:JSON.stringify({image:image||'/images/docs-hero.webp',video})};
})

function configuredWallpaper() {
  const {image,video}=configuredSources()
  if (!image && !video) return ''
  const poster = '<img src="' + (image || '/images/docs-hero.webp') + '" alt="">'
  const motion = video ? '<video muted loop playsinline preload="none" tabindex="-1" data-src="' + video + '"></video>' : ''
  return '<div class="bf-wallpaper" aria-hidden="true" data-site-wallpaper>' + poster + motion + '</div>'
}

const masthead = `<section class="bf-masthead bf-narrow-masthead" aria-labelledby="bf-site-heading">
  <div class="bf-masthead-inner">
    <div class="bf-masthead-copy">
      <img class="bf-journal-avatar" src="/images/avatar.jpg" alt="" width="54" height="54">
      <p class="bf-kicker">BUFAULT / JOURNAL</p>
      <h1 id="bf-site-heading">浮士德的学习手记</h1>
      <p class="bf-deck">今天学到哪，就记到哪。</p>
      <nav class="bf-masthead-links" aria-label="阅读入口"><a data-bf-resume data-bf-resume-label href="/docs/">继续学习 <span aria-hidden="true">↗</span></a><a href="%%FEATURED_URL%%">精选文章 <span aria-hidden="true">↗</span></a></nav>
      <div class="bf-appearance-controls">
        <button id="bf-appearance-open" class="bf-background-toggle" type="button" aria-haspopup="dialog" aria-label="首页背景设置" title="背景设置" hidden><span class="bf-background-label">背景</span></button>
      </div>
      <dialog id="bf-appearance" aria-labelledby="bf-appearance-title">
        <div class="bf-appearance-header"><h2 id="bf-appearance-title">首页外观</h2><form method="dialog"><button type="submit">关闭</button></form></div>
        <p class="bf-appearance-note">背景只保存在当前浏览器，不会上传或改动网站。</p>
        <fieldset><legend>默认背景</legend><label><input type="radio" name="bf-mode" value="wallpaper">动态壁纸</label><label><input type="radio" name="bf-mode" value="vscode">深灰 · VS Code</label></fieldset>
        <fieldset><legend>首页透底</legend>
          <label><input type="radio" name="bf-glass" value="clear">清透</label>
          <label><input type="radio" name="bf-glass" value="mist" checked>柔雾</label>
          <label><input type="radio" name="bf-glass" value="quiet">沉静</label>
        </fieldset>
        <div class="bf-appearance-files">
          <label for="bf-wallpaper-file">更换背景</label>
          <input id="bf-wallpaper-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,.jpg,.jpeg,.png,.webp,.avif,.mp4,.webm">
          <button id="bf-wallpaper-reset" type="button" disabled>恢复默认背景</button>
          <p class="bf-appearance-note">支持 JPG、PNG、WebP、AVIF、MP4、WebM。文件仅保存到当前浏览器，可用容量由浏览器决定。</p>
        </div>

          <details id="bf-personal-library">
            <summary>本机壁纸库</summary>
            <p class="bf-appearance-note">选择壁纸文件夹，按系列预览和切换。只保存你应用的那一款，文件不会上传。</p>
            <label for="bf-wallpaper-folder">选择壁纸文件夹</label>
            <input id="bf-wallpaper-folder" type="file" webkitdirectory multiple>
            <p id="bf-library-status" role="status"></p>
            <div id="bf-library-groups"></div>
            <section id="bf-library-preview" aria-label="壁纸预览" hidden>
              <p id="bf-library-name"></p>
              <img alt="待应用的壁纸" hidden>
              <video controls muted playsinline loop preload="metadata" hidden aria-label="动态壁纸预览"></video>
              <button id="bf-library-apply" type="button">用作首页背景</button>
            </section>
          </details>
        <label class="bf-motion-control"><input id="bf-pause-motion" type="checkbox">暂停动态背景</label>
        <p id="bf-appearance-status" role="status" aria-live="polite"></p>
      </dialog>
    </div>
  </div>
</section>`

const featuredPost = () => {
  const list = posts().filter(post => post.slug !== 'hello-world')
  return list.find(p => p.featured === true) || list.find(p => plain(p.content).length >= 120) || list[0]
}

function journalMasthead() {
  const feature = featuredPost()
  const library=hexo.locals.get('data')?.['published-wallpapers']
  const available=Array.isArray(library)&&library.some(item=>typeof item.id==='string'&&/^[a-z0-9-]+$/.test(item.id)&&fs.existsSync(path.join(hexo.source_dir,'media','wallpapers',item.id+'.mp4')))
  return masthead.replace('%%FEATURED_URL%%', feature ? escape(href(feature)) : '/archives/')
    .replace('<div class="bf-appearance-files">',available?'<p class="bf-appearance-note"><a href="/wallpapers/">浏览站点壁纸 ↗</a></p><div class="bf-appearance-files">':'<div class="bf-appearance-files">')
}

function journalEntries() {
  const recent = posts().slice(0, 6)
  const rows = recent.map(post => {
    const date = post.date.format('YYYY-MM-DD')
    const categories = (post.categories?.toArray?.() || []).map(c => c.name)
    const summary = categories.length ? escape(categories.join(' · ')) : snippets(post, 65)
    return `<li><a href="${escape(href(post))}"><strong>${escape(post.title)}</strong><time datetime="${escape(date)}">${escape(date.replaceAll('-','.'))}</time>${summary ? '<span class="bf-journal-summary">' + summary + '</span>' : ''}</a></li>`
  }).join('')
  const feature = featuredPost()
  return `<div class="bf-narrow-feed">
    <section class="bf-narrow-recent" aria-labelledby="bf-recent-heading">
      <header><h2 id="bf-recent-heading">最近文章</h2><a href="/archives/">全部归档 <span aria-hidden="true">↗</span></a></header>
      ${rows ? '<ol>' + rows + '</ol>' : '<p>新文章会整理在这里。</p>'}
    </section>
    ${feature ? `<article class="bf-narrow-feature" aria-labelledby="bf-feature-heading">
      <p class="bf-kicker">精选文章 / FEATURE</p>
      <h2 id="bf-feature-heading"><a href="${escape(href(feature))}">${escape(feature.title)}</a></h2>
      <p>${snippets(feature, 100)}</p>
      <a class="bf-entry-link" href="${escape(href(feature))}">阅读全文 <span aria-hidden="true">↗</span></a>
    </article>` : ''}
    <nav class="bf-narrow-footer" aria-label="更多入口"><a href="/notes/">笔记与复盘</a><a href="/categories/">分类</a><a href="/tags/">标签</a><a href="/write/">写作工坊</a></nav>
  </div>`
}

const indexHeading = `<div class="bf-section-head"><div><p class="bf-kicker">02 / JOURNAL</p><h2>最近文章</h2></div><a href="/archives/">全部归档 <span aria-hidden="true">↗</span></a></div>`

function related(post, all) {
  if (!post) return ''
  const tagSet = new Set((post.tags?.toArray?.() || []).map(t => t.name.toLowerCase()))
  const catSet = new Set((post.categories?.toArray?.() || []).map(c => c.name))
  const next = all.filter(p => p.path !== post.path).map(p => {
    const tags = (p.tags?.toArray?.() || []).filter(t => tagSet.has(t.name.toLowerCase())).length
    const cats = (p.categories?.toArray?.() || []).filter(t => catSet.has(t.name)).length
    return {p,score:tags*2+cats}
  }).filter(p => p.score>0).sort((x,y)=>y.score-x.score).slice(0,3)
  if (!next.length) return ''
  return `<section class="bf-related" aria-labelledby="bf-related-heading"><p class="bf-kicker">CONTINUE</p><h2 id="bf-related-heading">继续阅读</h2><ul>${next.map(({p})=>`<li><a href="${escape(href(p))}">${escape(p.title)} <span aria-hidden="true">↗</span></a></li>`).join('')}</ul></section>`
}

hexo.extend.filter.register('after_render:html', (html, data) => {
  if (html.includes('class="home-content-container"')) {
    const isFirst = !data?.path || data.path === 'index.html' || data.path === '/'
    return html.replace(/(<main\s[^>]*id="swup"[^>]*>)/, '$1' + (isFirst ? configuredWallpaper() + '<div class="bf-journal-page">' + journalMasthead() + journalEntries() + '</div>' : ''))
      .replace('<div class="home-content-container">', '<div class="home-content-container bf-journal">' + indexHeading)
  }
  if (!html.includes('class="post-page-container')) return html
  const page = String(data?.path || '').replace(/index\.html$/, '').replace(/^\/+/, '').replace(/\/$/, '')
  const all = posts()
  const post = all.find(p => p.path.replace(/index\.html$/, '').replace(/\/$/, '') === page)
  const picks = related(post, all)
  // Existing navigation and the theme's TOC remain intact. Put the cover after the metadata.
  let picture = ''
  return html.replace(/(<div class="article-title\b[^>]*>\s*)(<img[^>]*>)/,(_,start,img)=>{
      picture = img.replace(/<img\b/,'<img loading="lazy"')
      return start
    })
    .replace(/<div class="article-content markdown-body/, tag=>
      (picture ? '<figure class="bf-reading-cover">' + picture + '</figure>' : '') + tag)
    .replace(/<div class="comment-container\b|(?=\s*<div class="toc-content-container">)/, prefix => picks + prefix)
})
