'use strict'

// The same safe inline syntax is used in the editor, handbook and legacy
// Hexo pages. No arbitrary HTML, CSS values or scripts are accepted.
const colors = ['red','orange','green','blue','purple']
const colorPattern = /^:(red|orange|green|blue|purple)\[((?:\\.|[^\]\\\r\n])+)\]/
const markPattern = /^==((?:\\.|=(?!=)|[^=\\\r\n])+?)==/
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
function matchInline(src) {
  const mark = src.startsWith('==') && markPattern.exec(src)
  if (mark && mark[1].trim() === mark[1] && mark[1].length) {
    return { raw: mark[0], kind: 'highlight', text: mark[1].replace(/\\([=\\])/g,'$1') }
  }
  const color = src.startsWith(':') && colorPattern.exec(src)
  if (color && color[2].trim() === color[2] && color[2].length) {
    return { raw: color[0], kind: color[1], text: color[2].replace(/\\([\]\\])/g,'$1') }
  }
  return null
}
function renderInline(token) {
  const text = escape(token.text)
  return token.kind === 'highlight'
    ? '<mark class="bf-note-mark">'+text+'</mark>'
    : colors.includes(token.kind)
      ? '<span class="bf-note-color bf-note-'+token.kind+'">'+text+'</span>'
      : text
}
function markdownIt(md) {
  md.inline.ruler.before('emphasis','bf_note_format',(state,silent)=>{
    const m = matchInline(state.src.slice(state.pos,state.posMax))
    if (!m) return false
    if (!silent) {
      const token = state.push('bf_note_format','',0)
      token.meta = m
    }
    state.pos += m.raw.length
    return true
  })
  md.renderer.rules.bf_note_format = (tokens,i) => renderInline(tokens[i].meta)
}
function markedExtension() {
  return {
    name: 'bf_note_format', level: 'inline',
    start(src) {
      const a = src.indexOf('==')
      const b = src.search(/:(red|orange|green|blue|purple)\[/)
      return a < 0 ? b : b < 0 ? a : Math.min(a,b)
    },
    tokenizer(src) {
      const match = matchInline(src)
      if (match) return {type:'bf_note_format',...match}
    },
    renderer(token) { return renderInline(token) }
  }
}
module.exports = {markdownIt, markedExtension, matchInline, colors}
