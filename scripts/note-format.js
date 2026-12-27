'use strict'
const {markedExtension} = require('../guide/note-format.cjs')
hexo.extend.filter.register('marked:extensions', extensions => {
  extensions.push(markedExtension())
  return extensions
})
