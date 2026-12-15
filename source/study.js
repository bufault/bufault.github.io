// The handbook and the writer are standalone pages without Swup containers.
// Let the browser load them as full documents so Swup never leaves a partial
// transition behind when the browser's Back button returns to a Hexo page.
;(()=>{
  const isStandalone=pathname=>/^\/(?:docs|write)(?:\/|$)/.test(pathname)
  const patchSwup=swup=>{
    if(!swup||typeof swup.shouldIgnoreVisit!=='function'||swup.__bfIgnoreStandalone)return
    const original=swup.shouldIgnoreVisit.bind(swup)
    swup.shouldIgnoreVisit=(url,context)=>{
      try{
        const target=new URL(url,location.href)
        if(target.origin===location.origin&&isStandalone(target.pathname))return true
      }catch{}
      return original(url,context)
    }
    swup.__bfIgnoreStandalone=true
  }
  const init=()=>{
    patchSwup(window.swup)
    if(/^\/notes\/?$/.test(location.pathname))location.replace('/docs/'+location.search+location.hash)
  }
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href]')
    if(!a||a.origin!==location.origin||!/^\/(docs|write|notes)\//.test(a.pathname))return
    a.removeAttribute('target')
    a.setAttribute('data-no-swup','')
  },true)
  if(window.swup)init()
  else document.addEventListener('DOMContentLoaded',init,{once:true})
})()

document.addEventListener('input',event=>{
  if(!event.target.matches('#study-index input'))return
  const root=event.target.closest('#study-index')
  const query=event.target.value.trim().toLowerCase()
  let total=0
  root.querySelectorAll('details').forEach(group=>{
    let count=0
    group.querySelectorAll('.study-row').forEach(row=>{
      row.hidden=!row.textContent.toLowerCase().includes(query)
      if(!row.hidden)count++
    })
    group.hidden=!!query&&!count
    group.open=true
    group.querySelector('small').textContent=count+' 篇'
    total+=count
  })
  root.querySelector('[role=status]').hidden=!query||total>0
  root.querySelector('button').hidden=!!query&&!total
  root.querySelector('button').textContent='全部收起'
})
document.addEventListener('click',event=>{
  if(!event.target.matches('#study-index button'))return
  const groups=[...event.target.closest('#study-index').querySelectorAll('details:not([hidden])')]
  const open=groups.some(group=>!group.open)
  groups.forEach(group=>group.open=open)
})
document.addEventListener('toggle',event=>{
  if(!event.target.matches?.('#study-index details'))return
  const root=event.target.closest('#study-index')
  root.querySelector('button').textContent=root.querySelector('details:not([hidden]):not([open])')?'全部展开':'全部收起'
},true)
