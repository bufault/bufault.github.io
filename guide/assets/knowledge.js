(() => {
  const root = document.documentElement;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const smoothBehavior = reduceMotion ? 'auto' : 'smooth';

  // 主题：head 里的内联脚本会先设置一次，避免闪烁。
  const themeButton = $('#themeToggle');
  if (themeButton) {
    const syncTheme = () => {
      const dark = root.dataset.theme === 'dark';
      themeButton.title = dark ? '切换到浅色' : '切换到深色';
      themeButton.setAttribute('aria-label', themeButton.title);
    };
    syncTheme();
    themeButton.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('bf-docs-theme', root.dataset.theme); } catch {}
      syncTheme();
    });
  }

  // 手机侧滑目录
  const sidebar = $('#sidebar');
  const backdrop = $('#sidebarBackdrop');
  const menuButton = $('#menuBtn');
  const sidebarClose = $('#sidebarClose');
  const setMenu = open => {
    if (!sidebar) return;
    sidebar.classList.toggle('open', open);
    backdrop?.classList.toggle('show', open);
    menuButton?.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('menu-open', open);
    if (open) sidebarClose?.focus();
  };
  const closeMenu = () => {
    if (sidebar?.classList.contains('open')) setMenu(false);
  };
  menuButton?.addEventListener('click', () => setMenu(!sidebar.classList.contains('open')));
  sidebarClose?.addEventListener('click', closeMenu);
  backdrop?.addEventListener('click', closeMenu);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMenu();
  });

  const chaptersRoot = $('#chapters');
  if (!chaptersRoot) return; // 写作说明等普通页面只需要主题按钮

  const cards = $$('.card', chaptersRoot);
  const cardById = new Map(cards.map(card => [card.id, card]));
  const entryLinks = $$('.toc-item');
  const entryLinkById = new Map(entryLinks.map(link => [link.dataset.entry, link]));
  const chapterBlocks = $$('.chapter-block', chaptersRoot);

  const chapterInfo = new Map();
  for (const chapter of $$('.toc-chapter')) {
    const key = chapter.dataset.sec;
    chapterInfo.set(key, {
      n: key,
      button: $('.toc-chapter-btn', chapter),
      fold: $('.fold-btn', chapter),
      sub: $('.toc-sub', chapter),
      countEl: $('.cnt', chapter),
      items: $$('.toc-item', chapter).map(link => ({ link, card: cardById.get(link.dataset.entry) })),
    });
  }

  // Keep the stored chapter order. Group adjacent paths for display only.
  const groups=[];
  for(const chapter of $$('.toc-chapter')){
    const title=$('.st',chapter);
    const parts=title.textContent.split('/').map(s=>s.trim()).filter(Boolean);
    if(parts.length<2){groups.length=0;continue}
    title.textContent=parts.pop();
    let parent=chapter.parentElement;
    for(const [i,name] of parts.entries()){
      if(groups[i]?.name!==name){
        groups.length=i;
        const details=document.createElement('details'),summary=document.createElement('summary');
        summary.textContent=name;details.className='toc-folder';details.open=true;details.append(summary);
        if(i===0)chapter.before(details);else parent.append(details);
        groups.push({name,details});
      }
      parent=groups[i].details;
    }
    groups.length=parts.length;
    parent.append(chapter);
  }
  const allButton = $('#allSections');
  const allCount = $('#allCount');
  const typeChips = $$('[data-type-filter]');
  const tagChips = $$('[data-tag-filter]');
  const searchForm = $('#searchForm');
  const searchInput = $('#searchInput');
  const searchClear = $('#searchClear');
  const shownCount = $('#cnt');
  const totalCount = $('#tot');
  const empty = $('#empty');
  const emptyTitle = $('#emptyTitle');

  const state = { q: '', sec: '', type: new Set(), tag: new Set() };
  const manualFolds = new Map();
  let activeId = '';
  let activeCard = null;
  let activeLink = null;
  let activeFrame = 0;
  let searchTimer = 0;
  let spyLocked = false;
  let spyLockTimer = 0;

  const params = new URLSearchParams(location.search);
  state.q = params.get('q') || '';
  state.sec = params.get('sec') || '';
  for (const value of (params.get('type') || '').split(',').filter(Boolean)) state.type.add(value);
  for (const value of (params.get('tag') || '').split(',').filter(Boolean)) state.tag.add(value);
  if (state.sec && !chapterInfo.has(state.sec)) state.sec = '';

  const matchesBase = card => {
    if (state.type.size && !state.type.has(card.dataset.type)) return false;
    if (state.tag.size) {
      let tags = [];
      try { tags = JSON.parse(card.dataset.tags || '[]'); } catch {}
      if (![...state.tag].some(tag => tags.includes(tag))) return false;
    }
    const query = state.q.trim().toLowerCase();
    if (query) {
      const terms = query.split(/\s+/).filter(Boolean);
      const haystack = card.dataset.search || '';
      if (!terms.every(term => haystack.includes(term))) return false;
    }
    return true;
  };

  const syncControls = () => {
    for (const chip of typeChips) chip.setAttribute('aria-pressed', String(state.type.has(chip.dataset.typeFilter)));
    for (const chip of tagChips) chip.setAttribute('aria-pressed', String(state.tag.has(chip.dataset.tagFilter)));
    if (searchClear) searchClear.hidden = !state.q.trim();
    allButton?.setAttribute('aria-pressed', String(!state.sec));
    for (const chapter of chapterInfo.values()) {
      const selected = chapter.n === state.sec;
      chapter.button.classList.toggle('selected', selected);
      chapter.button.setAttribute('aria-pressed', String(selected));
    }
  };

  const buildUrl = hashOverride => {
    const query = new URLSearchParams();
    if (state.q.trim()) query.set('q', state.q.trim());
    if (state.sec) query.set('sec', state.sec);
    if (state.type.size) query.set('type', [...state.type].join(','));
    if (state.tag.size) query.set('tag', [...state.tag].join(','));
    let hash = hashOverride !== undefined ? hashOverride : location.hash;
    if (hash) {
      const target = cardById.get(hash.slice(1));
      if (!target || target.hidden) hash = '';
    }
    const queryString = query.toString();
    return (queryString ? `?${queryString}` : location.pathname) + hash;
  };

  const writeUrl = hashOverride => {
    const next = buildUrl(hashOverride);
    const current = location.pathname + location.search + location.hash;
    if (next !== current) history.replaceState(history.state, '', next);
  };

  const updateTocOpen = () => {
    const activeChapter = activeCard?.dataset.sec || '';
    for (const chapter of chapterInfo.values()) {
      let open = state.sec ? chapter.n === state.sec : chapter.n === activeChapter;
      if (manualFolds.has(chapter.n)) open = manualFolds.get(chapter.n);
      chapter.sub.hidden = !open;
      chapter.fold.classList.toggle('open', open);
      chapter.fold.setAttribute('aria-expanded', String(open));
    }
  };

  const setActive = card => {
    const nextId = card ? card.id : '';
    if (nextId === activeId) {
      activeCard = card || null;
      return;
    }
    activeLink?.classList.remove('on');
    activeId = nextId;
    activeCard = card || null;
    activeLink = nextId ? entryLinkById.get(nextId) || null : null;
    if (activeLink) {
      activeLink.classList.add('on');
      const linkRect = activeLink.getBoundingClientRect();
      const sidebarRect = sidebar?.getBoundingClientRect();
      if (sidebar && activeLink.offsetParent && sidebarRect
          && (linkRect.top < sidebarRect.top + 48 || linkRect.bottom > sidebarRect.bottom - 48)) {
        const top = sidebar.scrollTop + linkRect.top - sidebarRect.top - Math.max(60, sidebar.clientHeight / 3);
        sidebar.scrollTo({ top, behavior: smoothBehavior });
      }
    }
    updateTocOpen();
  };

  const computeActive = () => {
    activeFrame = 0;
    if (spyLocked||document.body.classList.contains('writing')||document.body.classList.contains('single')) return;
    const topbar = $('.topbar');
    const threshold = (topbar ? topbar.getBoundingClientRect().height : 58) + 26;
    let next = null;
    for (const card of cards) {
      if (card.hidden) continue;
      if (card.getBoundingClientRect().top <= threshold) next = card;
      else break;
    }
    setActive(next);
  };

  const scheduleActive = () => {
    if (activeFrame) return;
    activeFrame = requestAnimationFrame(computeActive);
  };

  const releaseSpy = () => {
    if (!spyLocked) return;
    spyLocked = false;
    clearTimeout(spyLockTimer);
    window.removeEventListener('scrollend', releaseSpy);
    scheduleActive();
  };

  const lockSpy = card => {
    spyLocked = true;
    clearTimeout(spyLockTimer);
    window.removeEventListener('scrollend', releaseSpy);
    setActive(card);
    if ('onscrollend' in window) window.addEventListener('scrollend', releaseSpy, { once: true });
    spyLockTimer = setTimeout(releaseSpy, 1500);
  };

  const flashCard = (card, delay = 0) => {
    if (!card) return;
    clearTimeout(card._flashTimer);
    setTimeout(() => {
      card.classList.remove('flash');
      void card.offsetWidth;
      card.classList.add('flash');
      card._flashTimer = setTimeout(() => card.classList.remove('flash'), 1800);
    }, delay);
  };

  const toTop = () => {
    lockSpy(null);
    window.scrollTo({ top: 0, behavior: smoothBehavior });
  };

  const applyFilters = () => {
    const baseVisible = new Map();
    let baseCount = 0;
    for (const card of cards) {
      const visible = matchesBase(card);
      baseVisible.set(card, visible);
      if (visible) baseCount++;
    }

    for (const card of cards) {
      card.hidden = !(baseVisible.get(card) && (!state.sec || card.dataset.sec === state.sec));
    }
    for (const block of chapterBlocks) {
      const inBlock = $$('.card', block);
      const visibleInBlock = inBlock.filter(card => baseVisible.get(card)).length;
      const shownInBlock = inBlock.some(card => !card.hidden);
      block.hidden = !shownInBlock || !!(state.sec && block.dataset.sec !== state.sec);
      const countEl = $('.chapter-count', block);
      if (countEl) countEl.textContent = `${visibleInBlock} 条`;
    }
    for (const chapter of chapterInfo.values()) {
      let count = 0;
      for (const { link, card } of chapter.items) {
        const visible = !!baseVisible.get(card);
        link.hidden = !visible;
        if (visible) count++;
      }
      chapter.countEl.textContent = String(count);
      chapter.button.classList.toggle('is-empty', count === 0);
    }
    if (allCount) allCount.textContent = String(baseCount);
    const visibleCards = cards.filter(card => !card.hidden);
    const shown = visibleCards.length;
    visibleCards.forEach((card, i) => {
      let nav = $('.reading-links',card);
      if (!nav) {
        nav=document.createElement('nav');
        nav.className='reading-links';
        card.append(nav);
      }
      nav.replaceChildren();
      for(const [label,target] of [['上一篇',visibleCards[i-1]],['下一篇',visibleCards[i+1]]]){
        if(!target) continue;
        const link=document.createElement('a');
        link.href='#'+target.id;
        link.textContent=label+' · '+$('h3',target).textContent;
        link.onclick=e=>{e.preventDefault();goToCard(target)};
        nav.append(link);
      }
    });
    if (shownCount) shownCount.textContent = String(shown);
    if (totalCount) totalCount.textContent = String(cards.length);
    if (empty) empty.hidden = shown > 0;
    if (emptyTitle) {
      emptyTitle.textContent = shown === 0
        ? (cards.length ? '没有符合条件的学习笔记' : '还没有可以显示的学习笔记')
        : '';
    }
    for(const group of $$('.toc-folder')){
      group.hidden=!$$('.toc-item',group).some(link=>!link.hidden);
      if(state.q||group.querySelector('[aria-pressed="true"]'))group.open=true;
    }
    syncControls();
    updateTocOpen();
    writeUrl();
    scheduleActive();
  };

  const setSection = next => {
    state.sec = next;
    manualFolds.clear();
    syncControls();
    applyFilters();
    closeMenu();
    toTop();
  };

  for (const chapter of chapterInfo.values()) {
    chapter.button.addEventListener('click', () => {
      if (state.sec === chapter.n) {
        manualFolds.set(chapter.n, chapter.sub.hidden);
        updateTocOpen();
        return;
      }
      setSection(chapter.n);
    });
    chapter.fold.addEventListener('click', event => {
      event.stopPropagation();
      manualFolds.set(chapter.n, chapter.sub.hidden);
      updateTocOpen();
    });
  }
  allButton?.addEventListener('click', () => setSection(''));
  for (const chip of typeChips) {
    chip.addEventListener('click', () => {
      const value = chip.dataset.typeFilter;
      if (state.type.has(value)) state.type.delete(value);
      else state.type.add(value);
      applyFilters();
      toTop();
    });
  }
  for (const chip of tagChips) {
    chip.addEventListener('click', () => {
      const value = chip.dataset.tagFilter;
      if (state.tag.has(value)) state.tag.delete(value);
      else state.tag.add(value);
      applyFilters();
      toTop();
    });
  }

  searchForm?.addEventListener('submit', event => event.preventDefault());
  searchInput?.addEventListener('input', () => {
    const nextQuery = searchInput.value;
    if (searchClear) searchClear.hidden = !nextQuery.trim();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const wasEmpty = !state.q.trim();
      state.q = nextQuery;
      applyFilters();
      if (wasEmpty && state.q.trim()) toTop();
    }, 120);
  });
  searchClear?.addEventListener('click', () => {
    clearTimeout(searchTimer);
    if (searchInput) searchInput.value = '';
    state.q = '';
    applyFilters();
    toTop();
    searchInput?.focus();
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
      event.preventDefault();
      searchInput?.focus();
    }
  });

  // The library remains mounted while one private editor handles all write actions.
  const tabs=$('#workspaceTabs'),desk=$('#desk'),opened=new Map(),positions=new Map()
  let current='home',lastRead='home',frame=null,ready=false,request=null
  const first=location.hash.slice(1)
  const initialPanel=params.get('panel'),initialFile=params.get('edit')
  const label=card=>$('h3',card).textContent
  const theme=()=>frame?.contentWindow?.postMessage({kind:'palette',value:root.dataset.theme},location.origin)
  themeButton?.addEventListener('click',theme)
  function rememberTabs(){
    try{sessionStorage.setItem('bf.openTabs',JSON.stringify([...opened.keys()].filter(id=>cardById.has(id))))}catch{}
  }
  try{
    for(const id of JSON.parse(sessionStorage.getItem('bf.openTabs')||'[]')){
      if(cardById.has(id))opened.set(id,label(cardById.get(id)))
    }
  }catch{}
  function drawTabs(){
    tabs.replaceChildren()
    for(const [key,title] of [['home','总览'],...opened]){
      const wrap=document.createElement('span'),button=document.createElement('button')
      wrap.className=key+(current===key?' selected':'')
      button.textContent=title;button.title=title
      if(current===key)button.setAttribute('aria-current','page')
      button.onclick=()=>switchTo(key)
      wrap.append(button)
      if(cardById.has(key)){
        const x=document.createElement('button')
        x.textContent='×';x.setAttribute('aria-label','关闭 '+title)
        x.onclick=()=>{
          opened.delete(key);positions.delete(key)
          if(key===current)switchTo([...opened.keys()].at(-1)||'home')
          else drawTabs()
        }
        wrap.append(x)
      }
      tabs.append(wrap)
    }
    rememberTabs()
    const active=$('.selected',tabs)
    if(active)tabs.scrollLeft=active.offsetLeft-tabs.offsetLeft-30
  }
  function switchTo(key,push=true){
    const card=cardById.get(key)
    if(!card&&!['home','editor','submitted'].includes(key))key='home'
    if(key==='submitted'&&!$('#publishedPreview'))key='home'
    const old=current
    positions.set(old,scrollY)
    current=key
    if(card||key==='home')lastRead=key
    closeMenu()
    document.body.classList.toggle('writing',key==='editor'||key==='submitted')
    document.body.classList.toggle('single',!!card)
    desk.hidden=key!=='editor'&&key!=='submitted'
    if(frame)frame.hidden=key!=='editor'
    if($('#publishedPreview'))$('#publishedPreview').hidden=key!=='submitted'
    for(const el of [...cards,...chapterBlocks])el.classList.remove('picked')
    if(card){
      if(card.hidden){
        state.sec='';state.q='';state.type.clear();state.tag.clear()
        searchInput.value='';applyFilters()
      }
      opened.set(key,label(card))
      card.classList.add('picked');card.closest('.chapter-block').classList.add('picked')
      setActive(card)
    }
    if(key==='editor')opened.set(key,'写作')
    drawTabs()
    const baseURL=new URL(buildUrl(card?'#'+key:''),location.href)
    if(key==='editor')baseURL.searchParams.set('panel','write')
    const url=baseURL.pathname+baseURL.search+baseURL.hash
    if(push&&old!==key)history.pushState({panel:key},'',url)
    else history.replaceState({panel:key},'',url)
    window.scrollTo({top:positions.get(key)||0,behavior:'instant'})
  }
  const goToCard=card=>{if(card)switchTo(card.id)}
  function openDesk(action='resume',file=''){
    switchTo('editor')
    if(!frame){
      frame=document.createElement('iframe')
      frame.title='笔记工坊'
      frame.src='/write/?embedded=1'
      desk.append(frame)
    }
    if(action!=='resume')request={kind:'command',action,file}
    sendRequest()
  }
  function sendRequest(){
    if(!ready)return
    theme()
    if(request){frame.contentWindow.postMessage(request,location.origin);request=null}
  }
  window.addEventListener('message',event=>{
    if(!frame||event.origin!==location.origin||event.source!==frame.contentWindow)return
    const data=event.data
    if(data?.kind==='ready'){ready=true;sendRequest()}
    if(data?.kind==='read')switchTo(lastRead)
    if(data?.kind==='submitted'){
      $('#publishedPreview')?.remove()
      const preview=document.createElement('article'),message=document.createElement('p')
      preview.id='publishedPreview';preview.className='card markdown'
      message.textContent='已提交 · 当前为本机预览，等待网站更新'
      preview.append(message,frame.contentDocument.getElementById('view').cloneNode(true))
      desk.append(preview)
      opened.set('submitted','发布预览')
      if(current==='editor')switchTo('submitted')
    }
  })
  document.addEventListener('click',e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
    const link=e.target.closest('a')
    if(!link||link.origin!==location.origin)return
    if(link.pathname==='/write/'){
      e.preventDefault();e.stopPropagation()
      const args=new URL(link.href).searchParams
      openDesk(args.has('edit')?'edit':args.get('view')==='arrange'?'arrange':link.classList.contains('write-link')?'resume':'new',args.get('edit')||'')
    }else if(link.matches('.brand')){
      e.preventDefault();switchTo('home')
    }
  },true)
  for(const card of cards){
    const h=$('h3',card),b=document.createElement('button')
    b.textContent=h.textContent;b.onclick=()=>goToCard(card);h.replaceChildren(b)
  }
  for(const input of [searchInput,searchClear,allButton,...typeChips,...tagChips,...[...chapterInfo.values()].map(c=>c.button)]){
    input?.addEventListener(input===searchInput?'input':'click',()=>{if(current!=='home')switchTo('home')},true)
  }
  window.addEventListener('popstate',e=>{
    const key=e.state?.panel||location.hash.slice(1)||'home'
    if(key==='editor'&&!frame)openDesk()
    else switchTo(key,false)
  })
  window.addEventListener('pagehide',()=>{
    try{sessionStorage.setItem('bf.lastPosition',JSON.stringify([current,scrollY]))}catch{}
  })
  for (const link of entryLinks) {
    link.addEventListener('click', event => {
      event.preventDefault();
      const card = cardById.get(link.dataset.entry);
      if (!card) return;
      closeMenu();
      goToCard(card);
    });
  }

  try {
    const saved=JSON.parse(localStorage.getItem('bf.reading'));
    const last=cardById.get(saved?.id);
    if(last&&!location.hash&&!location.search){
      const resume=document.createElement('button');
      resume.className='resume-reading';
      resume.textContent='继续阅读 · '+$('h3',last).textContent;
      resume.onclick=()=>{
        goToCard(last)
        window.scrollTo({top:last.getBoundingClientRect().top+scrollY+saved.offset,behavior:smoothBehavior});
        resume.hidden=true;
      };
      chaptersRoot.before(resume);
    }
    const remember=()=>{
      if(!activeCard||activeCard.hidden)return;
      const rect=activeCard.getBoundingClientRect();
      if(rect.top<innerHeight&&rect.bottom>0)localStorage.setItem('bf.reading',JSON.stringify({id:activeCard.id,offset:-rect.top}));
    };
    window.addEventListener('pagehide',remember);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)remember()});
  }catch{}
  if (searchInput) searchInput.value = state.q;
  syncControls();
  applyFilters();
  window.addEventListener('scroll', scheduleActive, { passive: true });
  window.addEventListener('resize', scheduleActive);

  if(initialPanel==='write'){current='editor';openDesk(initialFile?'edit':params.get('view')==='arrange'?'arrange':'resume',initialFile||'')}
  else if(history.state?.panel==='editor')openDesk()
  else switchTo(cardById.has(first)?first:'home',false)
  if(performance.getEntriesByType('navigation')[0]?.type==='reload'){
    try{
      const [id,y]=JSON.parse(sessionStorage.getItem('bf.lastPosition'))
      if(id===current)window.scrollTo(0,y)
    }catch{}
  }
})();
