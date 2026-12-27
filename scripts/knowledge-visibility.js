'use strict'

// Study-note Markdown stays in the existing source tree, but blog feeds only
// receive actual articles. Keep note permalinks and the study index intact.
const groups = new Set(['知识点笔记','错题记录','阶段总结'])
const isStudy = post => (post.categories?.toArray?.() || []).some(c => groups.has(c.name))
const articles = posts => posts.filter(post => !isStudy(post))

function taxonomy(items) {
  const result = items.toArray().flatMap(item => {
    const posts = articles(item.posts)
    if (!posts.length) return []
    // Preserve the warehouse model prototype and its name/path getters,
    // without mutating the original category/tag or its relations.
    const view = Object.create(item)
    Object.defineProperties(view, {
      posts: { value: posts, enumerable: true },
      length: { value: posts.length, enumerable: true }
    })
    return [view]
  })
  return new items.constructor(result)
}
function articleLocals(locals) {
  return { ...locals, posts: articles(locals.posts), categories: taxonomy(locals.categories), tags: taxonomy(locals.tags) }
}

// The four collection generators must paginate only real articles.
// Do this after plugins register them, but once per Hexo process.
let wrapped = false
hexo.extend.filter.register('before_generate', function () {
  if (wrapped) return
  wrapped = true
  for (const name of ['index','archive','category','tag']) {
    const generate = hexo.extend.generator.get(name)
    if (generate) hexo.extend.generator.register(name, function (locals) {
      return generate.call(this, articleLocals(locals))
    })
  }
}, 1)

// Redefine's archive template uses site.posts, and its category/tag
// overviews use site.categories/tags. Filter that presentation too.
// Other consumers (the handbook, legacy study index and post generator)
// still see the full, original collection.
hexo.extend.filter.register('template_locals', locals => {
  locals.site = articleLocals(locals.site)
  if (locals.page.__post && !isStudy(locals.page)) {
    const timeline = locals.site.posts.sort('-date').toArray()
    const index = timeline.findIndex(p => p._id === locals.page._id)
    locals.page.prev = index > 0 ? timeline[index-1] : undefined
    locals.page.next = index >= 0 && index+1 < timeline.length ? timeline[index+1] : undefined
  }
  return locals
}, 20)
