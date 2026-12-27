'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const yaml = require('js-yaml')
const MarkdownIt = require('markdown-it')
const hljs = require('highlight.js')
const { markdownIt: noteFormat } = require('./note-format.cjs')
const { formatChapterNumbers, normalizeScheme } = require('./chapter-numbering.cjs')

process.env.TZ = 'Asia/Shanghai'
const ROOT = process.cwd()
const POSTS_DIR = path.join(ROOT, 'source', '_posts')
const OUTLINE_FILE = path.join(ROOT, 'source', '_data', 'docs-outline.yml')
const ASSET_DIR = path.join(ROOT, 'guide', 'assets')
const OUT_DIR = path.join(ROOT, 'public', 'docs')
const GROUPS = ['知识点笔记', '错题记录', '阶段总结']

const escapeHtml = value => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')

const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value)
const chapterFallbackId = (title, index) => 'ch-' + crypto.createHash('sha1').update(`${index}:${title}`).digest('hex').slice(0, 8)
const noteId = file => 'note-' + crypto.createHash('sha1').update(file).digest('hex').slice(0, 10)

const markdown = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
  highlight(code, language) {
    if (language && hljs.getLanguage(language)) {
      try {
        return hljs.highlight(code, { language, ignoreIllegals: true }).value
      } catch {}
    }
    return markdown.utils.escapeHtml(code)
  },
})

markdown.use(noteFormat)

const defaultLinkOpen = markdown.renderer.rules.link_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options))
markdown.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet('href') || ''
  if (/^https?:/i.test(href)) {
    tokens[idx].attrSet('target', '_blank')
    tokens[idx].attrSet('rel', 'noopener noreferrer')
  }
  return defaultLinkOpen(tokens, idx, options, env, self)
}
const defaultImage = markdown.renderer.rules.image
markdown.renderer.rules.image = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet('loading', 'lazy')
  tokens[idx].attrSet('decoding', 'async')
  return defaultImage(tokens, idx, options, env, self)
}

function walkMarkdown(dir, prefix = '') {
  if (!fs.existsSync(dir)) return []
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walkMarkdown(fullPath, relative))
    else if (/\.md$/i.test(entry.name)) files.push(relative)
  }
  return files
}

function dateText(value) {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).replace(/T.*$/, '').slice(0, 10)
}

function readNotes() {
  const notes = []
  for (const relative of walkMarkdown(POSTS_DIR)) {
    const raw = fs.readFileSync(path.join(POSTS_DIR, relative), 'utf8').replace(/^\uFEFF/, '')
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/)
    if (!match) continue
    let data
    try {
      data = yaml.load(match[1], { schema: yaml.JSON_SCHEMA }) || {}
    } catch {
      continue
    }
    const categories = [data.categories ?? []].flat(Infinity).map(String)
    const type = GROUPS.find(group => categories.includes(group))
    if (!type || data.hidden || data.password || data.published === false || data.docs === false) continue
    const timestamp = Date.parse(data.date ?? '')
    if (Number.isFinite(timestamp) && timestamp > Date.now()) continue

    const tags = [data.tags ?? []].flat(Infinity).map(tag => String(tag).trim()).filter(Boolean)
    const title = String(data.title || path.parse(relative).name).replace(/[\r\n]/g, ' ')
    const body = raw.slice(match[0].length)
      .replace(/<!--\s*more\s*-->/gi, '')
      .replace(/^\r?\n/, '')
    const html = markdown.render(body)
    const searchBody = body.replace(/data:[^)\s]+/g, ' ')
    notes.push({
      file: relative.replaceAll('\\', '/'),
      id: noteId(relative.replaceAll('\\', '/')),
      title,
      type,
      tags,
      date: dateText(data.date),
      html,
      search: [title, type, ...tags, searchBody].join(' ').toLowerCase(),
    })
  }
  return notes
}

function readOutline() {
  if (!fs.existsSync(OUTLINE_FILE)) return { chapters:[], numbering:'mixed' }
  const raw = fs.readFileSync(OUTLINE_FILE, 'utf8').replace(/^\uFEFF/, '')
  let data
  try {
    data = yaml.load(raw, { schema: yaml.JSON_SCHEMA }) || {}
  } catch (error) {
    throw new Error(`无法解析 ${path.relative(ROOT, OUTLINE_FILE)}：${error.message}`)
  }
  const entries = Array.isArray(data.chapters) ? data.chapters : []
  const usedIds = new Set()
  const chapters = entries.map((entry, index) => {
    const object = entry && typeof entry === 'object' ? entry : { title: entry }
    const title = String(object.title || object.name || '未命名章节').trim() || '未命名章节'
    const baseId = safeId(object.id) ? object.id : chapterFallbackId(title, index)
    let id = baseId
    let suffix = 2
    while (usedIds.has(id)) id = `${baseId}-${suffix++}`
    usedIds.add(id)
    const refs = Array.isArray(object.notes) ? object.notes : []
    return {
      id,
      title,
      ...(typeof object.numberOverride==='string'?{numberOverride:object.numberOverride}:{}),
      notes: refs
        .filter(file => typeof file === 'string' && file.trim())
        .map(file => file.trim().replaceAll('\\', '/')),
    }
  })
  return {chapters,numbering:normalizeScheme(data.numbering)}
}

function editHref(file) {
  if (!file.includes('/')) return `/write/?edit=${encodeURIComponent(file)}`
  return `https://github.com/bufault/bufault.github.io/edit/main/source/_posts/${file.split('/').map(encodeURIComponent).join('/')}`
}

const badgeClass = type => ({
  '知识点笔记': 'badge-knowledge',
  '错题记录': 'badge-mistake',
  '阶段总结': 'badge-summary',
}[type] || 'badge-knowledge')

function makeChapters(notes, outline, scheme) {
  const byFile = new Map(notes.map(note => [note.file, note]))
  const firstRefs = new Set()
  const chapters = []
  for (const item of outline) {
    const chapterNotes = []
    const usedFiles = new Set()
    for (const file of item.notes) {
      if (usedFiles.has(file)) continue
      const note = byFile.get(file)
      if (!note) continue
      usedFiles.add(file)
      const entryId = firstRefs.has(file) ? `${note.id}--${item.id}` : note.id
      firstRefs.add(file)
      chapterNotes.push({ ...note, entryId, search: `${item.title} ${note.search}`.toLowerCase() })
    }
    chapters.push({ id: item.id, title: item.title, numberOverride:item.numberOverride, notes: chapterNotes })
  }
  const presentation=formatChapterNumbers(chapters,scheme)
  for(const chapter of chapters){
    const info=presentation.get(chapter.id)
    chapter.displayTitle=info.label;chapter.displayPath=info.displayPath;chapter.lineage=info.lineage
    for(const note of chapter.notes){
      note.displayTitle=info.notes.get(note.file)?.label||note.title
      note.search=(note.search+' '+chapter.displayPath+' '+note.displayTitle).toLowerCase()
    }
  }
  return chapters
}

function makeTags(notes) {
  const counts = new Map()
  for (const note of notes) for (const tag of note.tags) counts.set(tag, (counts.get(tag) || 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
}

function sidebarHtml(chapters, tags) {
  const types = GROUPS.filter(type => chapters.some(chapter => chapter.notes.some(note => note.type === type)))
  const typeGroup = types.length
    ? `<div class="side-group">
      <div class="gt">笔记类型 <small>可多选</small></div>
      <div class="chips" id="typeFilters">
        ${types.map(type => `<button class="chip" type="button" data-type-filter="${escapeHtml(type)}" aria-pressed="false">${escapeHtml(type)}</button>`).join('\n        ')}
      </div>
    </div>`
    : ''
  const sectionGroup = chapters.length
    ? `<div class="side-group">
      <div class="gt">章节 <small>点击筛选</small></div>
      <div class="sec-list" id="sectionFilters">
        <button class="sec-all" id="allSections" type="button" aria-pressed="true"><span>全部章节</span><i id="allCount">${new Set(chapters.flatMap(chapter => chapter.notes.map(note => note.id))).size}</i></button>
        ${chapters.map(chapter => `<div class="toc-chapter" data-sec="${escapeHtml(chapter.id)}" data-path="${escapeHtml(chapter.title)}" data-lineage="${escapeHtml(JSON.stringify(chapter.lineage))}">
          <div class="toc-row">
            <button class="toc-chapter-btn" type="button" data-sec="${escapeHtml(chapter.id)}" aria-pressed="false"><span class="st">${escapeHtml(chapter.displayTitle)}</span><i class="cnt">${chapter.notes.length}</i></button>
            <button class="fold-btn" type="button" data-fold="${escapeHtml(chapter.id)}" aria-label="展开 ${escapeHtml(chapter.title)}" aria-expanded="false" aria-controls="sub-${escapeHtml(chapter.id)}"><span class="fold">▸</span></button>
          </div>
          <div class="toc-sub" id="sub-${escapeHtml(chapter.id)}" data-sub="${escapeHtml(chapter.id)}" hidden>
            ${chapter.notes.map(note => `<a class="toc-item" data-entry="${note.entryId}" href="?sec=${encodeURIComponent(chapter.id)}#${note.id}"><span>${escapeHtml(note.displayTitle)}</span></a>`).join('\n            ')}
          </div>
        </div>`).join('\n        ')}
      </div>
    </div>`
    : '<div class="side-group"><div class="gt">章节</div><p class="side-empty">还没有已编排的笔记。</p></div>'
  const tagGroup = tags.length
    ? `<div class="side-group">
      <div class="gt">标签 <small>可多选</small></div>
      <div class="chips" id="tagFilters">
        ${tags.map(([tag]) => `<button class="chip" type="button" data-tag-filter="${escapeHtml(tag)}" aria-pressed="false">#${escapeHtml(tag)}</button>`).join('\n        ')}
      </div>
    </div>`
    : ''
  return `<aside class="sidebar" id="sidebar" aria-label="章节与筛选">
  <div class="sidebar-head"><span>目录</span><button class="icon-btn" id="sidebarClose" type="button" aria-label="关闭目录">×</button></div>
  ${typeGroup}
  ${sectionGroup}
  ${tagGroup}
  <div class="sidebar-foot">
    <a href="/docs/writing.html">写作与编辑说明</a>
  </div>
</aside>`
}

function cardsHtml(chapters) {
  return chapters.filter(chapter=>chapter.notes.length).map(chapter => `<section class="chapter-block" data-sec="${escapeHtml(chapter.id)}">
    <div class="chapter-title"><h2>${escapeHtml(chapter.displayPath)}</h2><span class="chapter-count">${chapter.notes.length} 条</span></div>
    ${chapter.notes.map(note => `<article class="card${note.type === '知识点笔记' ? ' knowledge-note' : ''}" data-file="${escapeHtml(note.file)}" id="${note.entryId}" data-note="${note.id}" data-sec="${escapeHtml(chapter.id)}" data-type="${escapeHtml(note.type)}" data-tags="${escapeHtml(JSON.stringify(note.tags))}" data-search="${escapeHtml(note.search)}">
      <header class="card-head">
        <h3>${escapeHtml(note.displayTitle)}</h3>
        <a class="edit-link" href="${escapeHtml(editHref(note.file))}" title="编辑这篇笔记">编辑</a>
        ${!note.file.includes('/') ? `<a class="edit-link note-delete" href="${escapeHtml(editHref(note.file))}&amp;delete=1" title="删除这条笔记">删除</a>` : ''}
      </header>
      <div class="meta">
        <span class="badge ${badgeClass(note.type)}">${escapeHtml(note.type)}</span>
        ${note.date ? `<time>${escapeHtml(note.date)}</time>` : ''}
        ${note.tags.length ? `<span class="tags">${note.tags.map(tag => `<span class="tag">#${escapeHtml(tag)}</span>`).join('')}</span>` : ''}
      </div>
      <div class="markdown">${note.html}</div>
    </article>`).join('\n    ')}
  </section>`).join('\n  ')
}

const themeInit = `<script>(function(){try{var k='bf-docs-theme',t=localStorage.getItem(k);if(t!=='light'&&t!=='dark')t='dark';document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}})()</script>`
const themeIcon = '<svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"></path></svg><svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.1A8.5 8.5 0 0 1 9.9 3.5 8.5 8.5 0 1 0 20.5 14.1Z"></path></svg>'

function pageHead(title, description, version) {
  return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="icon" href="/images/avatar.jpg">
${themeInit}
<link rel="stylesheet" href="/docs/knowledge.css?v=${version}">
<link rel="stylesheet" href="/editorial.css?v=${version}">
<script src="/appearance-boot.js"></script><script defer src="/inner-appearance.js"></script>
<script defer src="/docs/knowledge.js?v=${version}"></script>
</head>`
}

function indexHtml(notes, chapters, tags, version) {
  const total = notes.length
  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
${pageHead('笔记工作台 · bufault', 'bufault 的学习手册，把学过的知识整理成一本随时可以翻的笔记。', version)}
<body class="docs-page">
<header class="topbar">
  <div class="docs-identity">
    <a class="docs-return" href="/" aria-label="返回博客首页" title="返回博客首页"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"></path></svg><span>博客首页</span></a>
    <a class="brand" href="/docs/"><img src="/images/avatar.jpg" alt=""><span>学习笔记</span></a>
  </div>
  <button class="icon-btn menu-btn" id="menuBtn" type="button" aria-label="打开目录" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"></path></svg></button>
  <form class="search" id="searchForm" role="search">
    <span class="search-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg></span>
    <input id="searchInput" type="search" placeholder="搜索标题、标签或正文…" aria-label="搜索学习笔记" autocomplete="off" spellcheck="false">
    <button class="search-clear" id="searchClear" type="button" aria-label="清空搜索" hidden>×</button>
  </form>
  <div class="top-actions" id="workspaceNav">
    <a class="top-link" data-workspace-view="arrange" href="/write/?view=arrange">编排</a>
    <a class="top-link guide-link" href="/docs/writing.html">写作指南</a>
    <a class="top-link write-link" data-workspace-view="write" href="/write/">写笔记</a>
    <button class="icon-btn" id="themeToggle" type="button" aria-label="切换深浅色" title="切换深浅色">${themeIcon}</button>
  </div>
</header>
<div class="sidebar-backdrop" id="sidebarBackdrop"></div>
<button id="docsBackTop" type="button" aria-label="回到顶部" title="回到顶部" hidden>↑</button>
<p id="readerFeedback" class="reader-sr-only" role="status"></p>
<div class="layout">
  ${sidebarHtml(chapters, tags)}
  <main class="content">
    <div id="readerToolbar">
      <nav id="workspaceTabs" aria-label="工作台标签"></nav>
      <div id="readerModes" role="group" aria-label="笔记阅读方式">
        <button type="button" data-read-mode="flow" aria-pressed="true">连续阅读</button>
        <button type="button" data-read-mode="tabs" aria-pressed="false">单篇标签</button>
      </div>
      <button id="noteOutlineToggle" type="button" aria-controls="noteOutline" aria-expanded="false" hidden>大纲</button>
    </div>
    <section id="desk" hidden></section>
    <div class="reader-columns">
    <div class="doc">
      <section class="doc-hero" id="docTop" aria-labelledby="docTitle">
        <div class="doc-hero-label">BUFAULT　/　学习手册</div>
        <h1 id="docTitle">笔记总览</h1>
        <span class="doc-hero-sub">慢慢来，比较快。</span>
        <button type="button" class="resume-reading reader-start" id="readerStart" hidden>从第一篇开始</button>
      </section>
      <div class="doc-meta">
        <div class="stat" aria-live="polite">当前显示 <b id="cnt">${total}</b> 条，共 <span id="tot">${total}</span> 条</div>
        <div class="doc-links">
          <a href="/write/">＋ 记一个知识点</a>
          <a href="/docs/writing.html">写作与编辑说明 →</a>
        </div>
      </div>
      <div class="empty" id="empty"${total ? ' hidden' : ''}>
        <h2 id="emptyTitle">${total ? '没有符合条件的学习笔记' : '还没有可以显示的学习笔记'}</h2>
        <p>在笔记工坊写一篇「知识点笔记」「错题记录」或「阶段总结」，发布时选择已有章节或创建新章节。</p>
        <div class="doc-links"><a href="/write/">去写笔记</a><a href="/docs/writing.html">查看写作说明</a></div>
      </div>
      <div id="chapters">
        ${cardsHtml(chapters)}
      </div>
      <footer class="docs-foot">
        <span>bufault 的学习手册</span>
        <span>编辑后等待 GitHub Pages 更新，约 1 分钟。</span>
      </footer>
    </div>
    <aside id="noteOutline" aria-label="当前笔记大纲" hidden>
      <div class="note-outline-label">当前笔记大纲</div>
      <p id="noteOutlineTitle"></p>
      <progress id="noteProgress" max="100" value="0" aria-label="当前笔记浏览进度"></progress>
      <nav id="noteOutlineList" aria-label="当前笔记小节"></nav>
    </aside>
    </div>
  </main>
</div>
</body>
</html>`
}

function writingHtml(version) {
  const raw = fs.readFileSync(path.join(ROOT, 'guide', 'writing.md'), 'utf8')
  const html = markdown.render(raw)
  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
${pageHead('写作与归档 · 学习手册', '学习手册的写作、发布与编辑说明。', version)}
<body class="docs-guide-page">
<header class="topbar">
  <a class="brand" href="/docs/"><img src="/images/avatar.jpg" alt=""><span>学习手册</span></a>
  <span class="page-label">写作与归档</span>
  <div class="top-actions">
    <a class="top-link" href="/docs/">← 返回手册</a>
    <a class="top-link" href="/write/?view=arrange">编排</a>
    <a class="top-link write-link" href="/write/">写笔记</a>
    <button class="icon-btn" id="themeToggle" type="button" aria-label="切换深浅色" title="切换深浅色">${themeIcon}</button>
  </div>
</header>
<main class="page-wrap">
  <article class="page-card markdown">${html}</article>
</main>
</body>
</html>`
}

function main() {
  const eligibleNotes = readNotes()
  const outline = readOutline()
  const chapters = makeChapters(eligibleNotes, outline.chapters, outline.numbering)
  const notes = [...new Map(chapters.flatMap(chapter => chapter.notes.map(note => [note.id, note]))).values()]
  const tags = makeTags(notes)
  const css = fs.readFileSync(path.join(ASSET_DIR, 'knowledge.css'))
  const js = fs.readFileSync(path.join(ASSET_DIR, 'knowledge.js'))
  const version = crypto.createHash('sha1').update(css).update(js).update(fs.readFileSync(path.resolve(__dirname, '../source/editorial.css'))).digest('hex').slice(0, 10)

  fs.rmSync(OUT_DIR, { recursive: true, force: true })
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(path.join(OUT_DIR, 'knowledge.css'), css)
  fs.writeFileSync(path.join(OUT_DIR, 'knowledge.js'), js)
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), indexHtml(notes, chapters, tags, version))
  fs.writeFileSync(path.join(OUT_DIR, 'writing.html'), writingHtml(version))
  console.log(`docs: ${notes.length} notes, ${chapters.length} chapters (${eligibleNotes.length} eligible, ${outline.chapters.length} outline chapters) -> public/docs/`)
}

main()
