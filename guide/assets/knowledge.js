(() => {
  const root = document.documentElement;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const smoothBehavior = () => reduceMotion.matches ? 'instant' : 'smooth';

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
  if('scrollRestoration' in history)history.scrollRestoration='manual';

  const cards = $$('.card', chaptersRoot);
  const cardByEntry = new Map(cards.map(card => [card.id, card]));
  const keyOf = card => card.dataset.note || card.id;
  const cardsByNote = new Map();
  for (const card of cards) {
    const id = keyOf(card);
    if (!cardsByNote.has(id)) cardsByNote.set(id, []);
    cardsByNote.get(id).push(card);
  }
  const findCard = (id, sec) => {
    const entries = cardsByNote.get(id) || [];
    return entries.find(card => sec && card.dataset.sec === sec) || entries.find(card=>sec&&withinSection(card.dataset.sec,sec)&&!card.hidden) || entries.find(card=>sec&&withinSection(card.dataset.sec,sec)) || entries.find(card => !card.hidden) || entries[0];
  };
  const entryLinks = $$('.toc-item');
  const entryLinkById = new Map(entryLinks.map(link => [link.dataset.entry, link]));
  const chapterBlocks = $$('.chapter-block', chaptersRoot);
  const outline=$('#noteOutline'), outlineToggle=$('#noteOutlineToggle'), outlineList=$('#noteOutlineList'), noteProgress=$('#noteProgress');
  const headingCache=new WeakMap();
  let outlineCard=null, outlineEntries=[], outlineCurrent=null;
  const anchorParts=(hash=location.hash)=>{
    const [id, encoded='']=hash.slice(1).split('/',2);
    try{return {id,section:decodeURIComponent(encoded)}}catch{return {id,section:''}}
  };
  const anchorFor=(id,section)=>'#'+id+(section?'/'+encodeURIComponent(section):'');

  const chapterInfo = new Map();
  for (const chapter of $$('.toc-chapter')) {
    const key = chapter.dataset.sec;
    chapterInfo.set(key, {
      n: key,
      row:chapter,
      title:chapter.dataset.path||$('.st',chapter).textContent,
      path:(chapter.dataset.path||$('.st',chapter).textContent).split('/').map(s=>s.trim()).filter(Boolean).join(' / '),
      descendants:new Set([key]),
      matchCount:0,
      button: $('.toc-chapter-btn', chapter),
      fold: $('.fold-btn', chapter),
      sub: $('.toc-sub', chapter),
      countEl: $('.cnt', chapter),
      items: $$('.toc-item', chapter).map(link => ({ link, card: cardByEntry.get(link.dataset.entry) })),
    });
  }

  for(const chapter of chapterInfo.values())for(const child of chapterInfo.values())if(chapter.path&&child.path.startsWith(chapter.path+' / '))chapter.descendants.add(child.n);
  const withinSection=(entry,section)=>!section||entry===section||!!chapterInfo.get(section)?.descendants.has(entry);

  // Stable chapter IDs remain independent of display hierarchy. Build a
  // complete tree, including non-adjacent descendants and parents with notes.
  const treeRoot={children:new Map(),rows:[]};
  for(const chapter of $$('.toc-chapter')){
    const title=chapter.dataset.path||$('.st',chapter).textContent;
    let parts;try{parts=JSON.parse(chapter.dataset.lineage||'null')}catch{}
    if(!Array.isArray(parts)||!parts.length)parts=title.split('/').map(s=>s.trim()).filter(Boolean).map(name=>({name,label:name}));
    if(!parts.length)parts.push({name:title,label:title});
    let node=treeRoot;
    for(const {name,label} of parts){
      if(!node.children.has(name))node.children.set(name,{name,label,children:new Map(),rows:[]});
      node=node.children.get(name);
    }
    node.rows.push(chapter);
  }
  function mountTree(node,host){
    for(const child of node.children.values()){
      let parent=host;
      if(child.rows.length){
        // A configured chapter keeps its own identity, even if it has no
        // direct notes. Its own list also contains all actual subchapters.
        for(const row of child.rows){
          $('.st',row).textContent=child.label;
          $('.st',row).title=chapterInfo.get(row.dataset.sec).title;
          host.append(row);
        }
        parent=chapterInfo.get(child.rows[0].dataset.sec).sub;
      }else if(child.children.size){
        // An implied path segment is only a grouping label, not a saved chapter.
        const folder=document.createElement('details'),summary=document.createElement('summary');
        folder.className='toc-folder';folder.open=true;summary.textContent=child.label;folder.append(summary);host.append(folder);parent=folder;
      }
      mountTree(child,parent);
    }
  }
  const chapterHost=$('#sectionFilters');
  if(chapterHost)mountTree(treeRoot,chapterHost);
  for(const chapter of chapterInfo.values()){
    chapter.fold.hidden=!chapter.items.length&&chapter.descendants.size===1;
  }
  const allButton = $('#allSections');
  const allCount = $('#allCount');
  const typeChips = $$('[data-type-filter]');
  const tagChips = $$('[data-tag-filter]');
  const searchForm = $('#searchForm');
  const searchInput = $('#searchInput');
  const topShortcut=$('#docsBackTop'),feedback=$('#readerFeedback');
  searchInput?.setAttribute('title','Ctrl / ⌘ + K 或 / 搜索笔记');
  topShortcut.addEventListener('click',()=>window.scrollTo({top:0,behavior:smoothBehavior()}));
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

  const tagsOf = new Map(cards.map(card => {
    let tags = [];
    try { tags = JSON.parse(card.dataset.tags || '[]'); } catch {}
    return [card,new Set(Array.isArray(tags)?tags:[])];
  }));
  let renderedCards=[];
  const matchesBase = (card, terms) => {
    if(card.dataset.deleted==='true')return false;
    if (state.type.size && !state.type.has(card.dataset.type)) return false;
    if (state.tag.size) {
      if (![...state.tag].some(tag => tagsOf.get(card).has(tag))) return false;
    }
    if (!terms.every(term => (card.dataset.search || '').includes(term))) return false;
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
      const target = findCard(anchorParts(hash).id, state.sec);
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
      let open = !!activeChapter&&withinSection(activeChapter,chapter.n) || !!state.sec&&withinSection(state.sec,chapter.n);
      if (manualFolds.has(chapter.n)) open = manualFolds.get(chapter.n);
      if(state.q.trim()&&chapter.matchCount)open=true;
      chapter.sub.hidden = !open;
      chapter.fold.classList.toggle('open', open);
      chapter.fold.setAttribute('aria-expanded', String(open));
      chapter.fold.setAttribute('aria-label',(open?'收起 ':'展开 ')+chapter.title);
    }
  };

  const setActive = card => {
    const nextId = card ? card.id : '';
    if (nextId === activeId) {
      activeCard = card || null;
      return;
    }
    activeLink?.classList.remove('on');
    activeLink?.removeAttribute('aria-current');
    activeId = nextId;
    activeCard = card || null;
    activeLink = nextId ? entryLinkById.get(nextId) || null : null;
    if (activeLink) {
      activeLink.classList.add('on');
      activeLink.setAttribute('aria-current','location');
      const linkRect = activeLink.getBoundingClientRect();
      const sidebarRect = sidebar?.getBoundingClientRect();
      if (sidebar && activeLink.offsetParent && sidebarRect
          && (linkRect.top < sidebarRect.top + 48 || linkRect.bottom > sidebarRect.bottom - 48)) {
        const top = sidebar.scrollTop + linkRect.top - sidebarRect.top - Math.max(60, sidebar.clientHeight / 3);
        sidebar.scrollTo({ top, behavior: smoothBehavior() });
      }
    }
    updateTocOpen();
    paintOutline(card||renderedCards[0]||null);
  };

  function headingsOf(card){
    if(!card)return [];
    if(!headingCache.has(card)){
      const used=new Set();
      const found=$$('.markdown h1,.markdown h2,.markdown h3,.markdown h4,.markdown h5,.markdown h6',card).map(el=>{
        const text=el.textContent.trim();
        const base=text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'')||'section';
        let key=base,suffix=2;while(used.has(key))key=base+'-'+suffix++;
        used.add(key);el.id=card.id+'--part-'+key;
        return {el,text,key,depth:Number(el.tagName[1])};
      });
      headingCache.set(card,found);
    }
    return headingCache.get(card);
  }
  function closeOutline(){outline.removeAttribute('data-open');outlineToggle.setAttribute('aria-expanded','false')}
  outlineToggle.addEventListener('click',()=>{
    const open=outline.toggleAttribute('data-open');outlineToggle.setAttribute('aria-expanded',String(open));
    if(open)outlineList.querySelector('[aria-current],a')?.focus({preventScroll:true});
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&outline.hasAttribute('data-open')){closeOutline();outlineToggle.focus({preventScroll:true});}
  });
  function paintOutline(card){
    if(document.body.classList.contains('writing'))card=null;
    if(card&&outlineCard&&outline.hasAttribute('data-open'))return;
    if(outlineCard===card){updateOutlineCurrent();return}
    outlineCard=card;outlineCurrent=null;
    const entries=headingsOf(card),base=Math.min(...entries.map(x=>x.depth));
    outline.hidden=outlineToggle.hidden=entries.length===0;
    if(!entries.length)closeOutline();
    $('#noteOutlineTitle').textContent=card?$('h3',card).textContent:'';
    outlineEntries=entries.map(item=>{
      const link=document.createElement('a');
      link.textContent=item.text;link.href=buildUrl(anchorFor(keyOf(card),item.key));
      link.style.setProperty('--outline-depth',Math.min(4,item.depth-base));
      link.onclick=event=>{
        if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        const open=outline.hasAttribute('data-open');closeOutline();
        if(open)outlineToggle.focus({preventScroll:true});
        jumpToHeading(card,item.key,true,smoothBehavior());
      };
      return {...item,link};
    });
    outlineList.replaceChildren(...outlineEntries.map(item=>item.link));
    updateOutlineCurrent();
  }
  function updateOutlineCurrent(forced){
    if(!outlineEntries.length||!outlineCard)return;
    const threshold=($('#readerToolbar')?.getBoundingClientRect().bottom??90)+22;
    const box=outlineCard.getBoundingClientRect();
    const percent=Math.max(0,Math.min(100,Math.round((threshold-box.top)*100/Math.max(1,box.height))));
    if(noteProgress.value!==percent)noteProgress.value=percent;
    let low=0,high=outlineEntries.length;
    while(low<high){const mid=(low+high)>>>1;if(outlineEntries[mid].el.getBoundingClientRect().top<=threshold)low=mid+1;else high=mid}
    const currentLink=(forced?outlineEntries.find(item=>item.key===forced):outlineEntries[low-1])?.link||null;
    if(currentLink===outlineCurrent)return;
    outlineCurrent?.removeAttribute('aria-current');
    outlineCurrent=currentLink;outlineCurrent?.setAttribute('aria-current','location');
  }

  const computeActive = () => {
    activeFrame = 0;
    const writing=document.body.classList.contains('writing');
    topShortcut.hidden=writing||scrollY<420;
    if(writing||spyLocked)return;
    if(document.body.classList.contains('single')){updateOutlineCurrent();return;}
    const threshold = ($('#readerToolbar')?.getBoundingClientRect().bottom ?? 90) + 20;
    let low=0,high=renderedCards.length;
    while(low<high){
      const mid=(low+high)>>>1;
      if(renderedCards[mid].getBoundingClientRect().top<=threshold)low=mid+1;
      else high=mid;
    }
    let currentCard=low?renderedCards[low-1]:null;
    // A short final note may not be scrollable all the way up to the reading
    // threshold. Keep its explicit selection while it is in view at the end.
    if(activeCard&&!activeCard.hidden&&anchorParts().id===keyOf(activeCard)&&scrollY+innerHeight>=document.documentElement.scrollHeight-2){
      const rect=activeCard.getBoundingClientRect();
      if(rect.top>threshold&&rect.top<innerHeight)currentCard=activeCard;
    }
    setActive(currentCard);
    if(currentCard)updateOutlineCurrent();else paintOutline(renderedCards[0]||null);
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
    window.scrollTo({ top: 0, behavior: smoothBehavior() });
  };

  const applyFilters = ({syncLocation=true}={}) => {
    const terms=state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const baseVisible = new Map();
    const matches = new Set(), included = new Set();
    for (const card of cards) {
      const visible = matchesBase(card,terms);
      baseVisible.set(card, visible);
      if (visible) matches.add(keyOf(card));
    }

    for (const card of cards) {
      const id = keyOf(card);
      const show = baseVisible.get(card) && !included.has(id) && withinSection(card.dataset.sec,state.sec);
      card.hidden = !show;
      if (show) included.add(id);
    }
    for (const block of chapterBlocks) {
      const inBlock = $$('.card', block);
      const visibleInBlock = inBlock.filter(card => baseVisible.get(card)).length;
      const shownInBlock = inBlock.some(card => !card.hidden);
      block.hidden = !shownInBlock;
      const countEl = $('.chapter-count', block);
      if (countEl) countEl.textContent = `${visibleInBlock} 条`;
    }
    const filtering=!!terms.length||!!state.type.size||!!state.tag.size;
    for (const chapter of chapterInfo.values()) {
      for (const { link, card } of chapter.items) link.hidden=!baseVisible.get(card);
      const references=new Set();
      for(const sec of chapter.descendants)for(const {card} of chapterInfo.get(sec).items)if(baseVisible.get(card))references.add(keyOf(card));
      const count=references.size;
      chapter.matchCount=count;
      chapter.countEl.textContent=String(count);
      chapter.button.classList.toggle('is-empty',count===0);
      chapter.row.hidden=filtering&&count===0&&!(state.sec&&withinSection(state.sec,chapter.n));
    }
    if (allCount) allCount.textContent = String(matches.size);
    const visibleCards = renderedCards = cards.filter(card => !card.hidden);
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
        link.href=buildUrl('#'+keyOf(target));
        link.textContent=label+' · '+$('h3',target).textContent;
        link.onclick=e=>{e.preventDefault();goToCard(target)};
        nav.append(link);
      }
    });
    if (shownCount) shownCount.textContent = String(shown);
    if (totalCount) totalCount.textContent = String(cardsByNote.size);
    if (empty) empty.hidden = shown > 0;
    if (emptyTitle) {
      emptyTitle.textContent = shown === 0
        ? (cards.length ? '没有符合条件的学习笔记' : '还没有可以显示的学习笔记')
        : '';
    }
    for(const group of $$('.toc-folder')){
      group.hidden=filtering&&!$$('.toc-chapter',group).some(row=>!row.hidden);
      if(state.q||group.querySelector('[aria-pressed="true"]'))group.open=true;
    }
    syncControls();
    updateTocOpen();
    if(syncLocation)writeUrl();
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
    const focus=document.activeElement;
    const plainSlash=event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!focus?.isContentEditable&&!/INPUT|TEXTAREA/.test(focus?.tagName||'');
    const quickSearch=(event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='k';
    if(searchInput&&(plainSlash||quickSearch)&&!document.body.classList.contains('writing')){
      event.preventDefault();
      searchInput?.focus();
      if(quickSearch)searchInput.select();
    }
  });

  // The library remains mounted while one private editor handles all write actions.
  const tabs=$('#workspaceTabs'),desk=$('#desk'),opened=new Map(),positions=new Map()
  const readerModes=$('#readerModes');
  let readingMode='flow';
  try{if(localStorage.getItem('bf.read-mode')==='tabs')readingMode='tabs'}catch{}
  let current='home',lastRead='home',frame=null,ready=false,request=null,deskView='write'
  function syncWorkspaceNav(){
    const active=current==='editor'?deskView:'';
    for(const link of $$('#workspaceNav [data-workspace-view]')){
      if(link.dataset.workspaceView===active)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
  }
  const syncReadingMode=()=>{
    for(const button of $$('[data-read-mode]',readerModes))button.setAttribute('aria-pressed',String(button.dataset.readMode===readingMode));
    readerModes.hidden=current==='editor'||current==='submitted';
  };
  const {id:first,section:firstSection}=anchorParts()
  const initialPanel=params.get('panel'),initialFile=params.get('edit')
  const label=card=>$('h3',card).textContent
  const theme=()=>frame?.contentWindow?.postMessage({kind:'palette',value:root.dataset.theme},location.origin)
  themeButton?.addEventListener('click',theme)
  function rememberTabs(){
    try{sessionStorage.setItem('bf.openTabs',JSON.stringify([...opened.keys()].filter(id=>cardsByNote.has(id))))}catch{}
  }
  try{
    for(const id of JSON.parse(sessionStorage.getItem('bf.openTabs')||'[]')){
      if(cardsByNote.has(id))opened.set(id,label(findCard(id)))
    }
  }catch{}
  function drawTabs(){
    tabs.replaceChildren()
    const visibleTabs=[...opened].filter(([key])=>readingMode==='tabs'||!cardsByNote.has(key));
    for(const [key,title] of [['home','总览'],...visibleTabs]){
      const wrap=document.createElement('span'),button=document.createElement('button')
      wrap.className=key+(current===key?' selected':'')
      button.textContent=title;button.title=title
      if(current===key)button.setAttribute('aria-current','page')
      button.onclick=()=>{if(key===current)return;const change=()=>switchTo(key);if(window.bfSlide)window.bfSlide(change,key==='home'?-1:1);else change();}
      wrap.append(button)
      if(cardsByNote.has(key)){
        const x=document.createElement('button')
        x.textContent='×';x.setAttribute('aria-label','关闭 '+title)
        x.onclick=()=>{
          opened.delete(key);positions.delete(key)
          if(key===current){
            const close=()=>switchTo([...opened.keys()].at(-1)||'home');
            if(window.bfSlide)window.bfSlide(close,-1);else close();
          }
          else drawTabs()
        }
        wrap.append(x)
      }
      tabs.append(wrap)
    }
    rememberTabs()
    syncReadingMode();
    syncWorkspaceNav();
    const active=$('.selected',tabs)
    if(active)tabs.scrollLeft=active.offsetLeft-tabs.offsetLeft-30
  }
  function softEnter(el){window.bfReveal?.(el)}
  function switchTo(key,push=true,chapter,route=true){
    const previousSec=state.sec,old=current,oldScroll=scrollY;
    if(chapter!==undefined)state.sec=chapterInfo.has(chapter)?chapter:'';
    const card=findCard(key,state.sec);
    if(card&&!withinSection(card.dataset.sec,state.sec))state.sec='';
    if(previousSec!==state.sec){manualFolds.clear();applyFilters({syncLocation:false})}
    if(!card&&!['home','editor','submitted'].includes(key))key='home'
    if(key==='submitted'&&!$('#publishedPreview'))key='home'
    positions.set(old,oldScroll)
    current=key
    if(card||key==='home')lastRead=key
    closeMenu()
    document.body.classList.toggle('writing',key==='editor'||key==='submitted')
    document.body.classList.toggle('single',!!card)
    desk.hidden=key!=='editor'&&key!=='submitted'
    if(frame)frame.hidden=key!=='editor'
    if($('#publishedPreview'))$('#publishedPreview').hidden=key!=='submitted'
    for(const el of $$('.picked',chaptersRoot))el.classList.remove('picked')
    if(card){
      if(card.hidden){
        state.q='';state.type.clear();state.tag.clear()
        searchInput.value='';applyFilters({syncLocation:false})
      }
      opened.set(key,label(card))
      card.classList.add('picked');card.closest('.chapter-block').classList.add('picked')
      setActive(card)
      if(old!==key||previousSec!==state.sec)softEnter(card)
    }
    if(key==='editor')opened.set(key,deskView==='arrange'?'编排':'写作')
    if(key==='editor'||key==='submitted')paintOutline(null);
    else if(card)paintOutline(card);
    else if(old!==key){setActive(null);paintOutline(null);scheduleActive();}
    if(old!==key){
      if(key==='editor'&&frame)softEnter(frame);
      if(key==='submitted')softEnter($('#publishedPreview'));
      if(key==='home')softEnter($('.doc'));
    }
    drawTabs()
    const baseURL=new URL(buildUrl(card?'#'+key:''),location.href)
    if(key==='editor'){baseURL.searchParams.set('panel','write');if(deskView==='arrange')baseURL.searchParams.set('view','arrange')}
    const url=baseURL.pathname+baseURL.search+baseURL.hash
    if(route){
      if(push&&(old!==key||previousSec!==state.sec))history.pushState({panel:key},'',url)
      else history.replaceState({panel:key},'',url)
    }
    window.scrollTo({top:positions.get(key)||0,behavior:'instant'})
  }
  function jumpInFlow(id,{chapter,push=true,behavior=smoothBehavior(),offset=0,section=''}={}){
    if(!cardsByNote.has(id))return;
    if(current!=='home')switchTo('home',false,chapter,false);
    else if(chapter!==undefined&&chapter!==state.sec){
      state.sec=chapterInfo.has(chapter)?chapter:'';manualFolds.clear();applyFilters({syncLocation:false});
    }
    let target=findCard(id,state.sec);
    if(target.hidden){
      state.sec='';state.q='';state.type.clear();state.tag.clear();manualFolds.clear();
      if(searchInput)searchInput.value='';applyFilters({syncLocation:false});target=findCard(id,'');
    }
    closeMenu();
    const item=section?headingsOf(target).find(entry=>entry.key===section):null;
    traceNoteLocation(id,item?.key||'',push);
    lockSpy(target);paintOutline(target);updateOutlineCurrent(item?.key);
    scrollToReadingTarget(item?.el||target,behavior,offset);
  }
  function traceNoteLocation(id,section,push){
    const url=buildUrl(anchorFor(id,section)),existing=location.pathname+location.search+location.hash;
    if(push&&url!==existing)history.pushState({panel:current},'',url);
    else history.replaceState({panel:current},'',url);
  }
  function scrollToReadingTarget(el,behavior,offset=0){
    const bar=$('#readerToolbar'),gap=(bar?.getBoundingClientRect().height||0)+($('.topbar')?.getBoundingClientRect().height||0)+14;
    window.scrollTo({top:Math.max(0,el.getBoundingClientRect().top+scrollY-gap+offset),behavior});
  }
  function jumpToHeading(card,section,push,behavior){
    if(readingMode==='flow'){jumpInFlow(keyOf(card),{section,push,behavior});return}
    const item=headingsOf(card).find(entry=>entry.key===section);
    if(!item)return;
    traceNoteLocation(keyOf(card),section,push);
    lockSpy(card);paintOutline(card);updateOutlineCurrent(item.key);
    scrollToReadingTarget(item.el,behavior);
  }
  function goToCard(card,chapter){
    if(!card)return;
    closeOutline();
    const scope=state.sec&&withinSection(card.dataset.sec,state.sec)?state.sec:chapter;
    if(readingMode==='flow'){
      // Preserve an already-selected parent scope when opening a descendant.
      jumpInFlow(keyOf(card),{chapter:state.sec?scope:undefined});
    }else if(window.bfSlide)window.bfSlide(()=>switchTo(keyOf(card),true,scope));
    else switchTo(keyOf(card),true,scope);
  }
  readerModes.addEventListener('click',event=>{
    const next=event.target.closest('button[data-read-mode]')?.dataset.readMode;
    if(!next||next===readingMode)return;
    const change=()=>{
    if(next===readingMode)return;
    const route=anchorParts();
    const at=activeCard||findCard(route.id,state.sec);
    const explicit=at&&route.id===keyOf(at)?route.section:'';
    const section=explicit||(outlineCurrent?.getAttribute('href')?anchorParts(new URL(outlineCurrent.href,location.href).hash).section:'');
    readingMode=next;
    try{localStorage.setItem('bf.read-mode',next)}catch{}
    if(at){
      if(next==='flow'){jumpInFlow(keyOf(at),{chapter:state.sec,behavior:'instant',push:false,section});softEnter(findCard(keyOf(at),state.sec));}
      else {switchTo(keyOf(at),false,state.sec);if(section)jumpToHeading(at,section,false,'instant');}
    }else softEnter($('.doc'));
    drawTabs();
    };
    if(window.bfSlide)window.bfSlide(change,next==='tabs'?1:-1);else change();
  });

  function openDesk(action='resume',file='',push=true){
    // On first load the iframe opens the desired view. For an existing editor,
    // leave the toolbar on its actual mode until the iframe acknowledges the change.
    if(!frame&&action!=='resume')deskView=action==='arrange'?'arrange':'write';
    switchTo('editor',push)
    if(!frame){
      frame=document.createElement('iframe')
      frame.title='笔记工坊'
      const url=new URL('/write/',location.origin)
      url.searchParams.set('embedded','1')
      if(deskView==='arrange')url.searchParams.set('view','arrange')
      const script=$('script[src*="/docs/knowledge.js"]')
      const version=script?new URL(script.src,location.href).searchParams.get('v'):''
      if(version)url.searchParams.set('v',version)
      frame.src=url.pathname+url.search
      const pending=document.createElement('p');pending.className='desk-loading';pending.setAttribute('role','status');pending.textContent='正在打开笔记工坊…';
      desk.append(pending,frame);
      frame.addEventListener('load',()=>{pending.remove();if(current==='editor')softEnter(frame)},{once:true});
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
    if(data?.kind==='mode'&&['write','arrange'].includes(data.file)){
      deskView=data.file
      if(opened.has('editor'))opened.set('editor',deskView==='arrange'?'编排':'写作')
      if(current==='editor'){
        const url=new URL(location.href);
        url.searchParams.set('panel','write')
        if(deskView==='arrange')url.searchParams.set('view','arrange');else url.searchParams.delete('view');
        history.replaceState({...history.state,panel:'editor'},'',url.pathname+url.search+url.hash)
        drawTabs()
      }
    }
    if(data?.kind==='read'){
      if(window.bfSlide)window.bfSlide(()=>switchTo(lastRead),-1);else switchTo(lastRead);
    }
    if(data?.kind==='deleted'&&typeof data.file==='string'){
      for(const card of cards.filter(c=>c.dataset.file===data.file)){
        card.dataset.deleted='true';
        const id=keyOf(card);opened.delete(id);positions.delete(id);cardsByNote.delete(id)
      }
      applyFilters({syncLocation:false});drawTabs();
      feedback.textContent='笔记已删除，等待网站更新。';
    }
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
      openDesk(args.has('edit')?(args.get('delete')==='1'?'delete':'edit'):args.get('view')==='arrange'?'arrange':link.classList.contains('write-link')?'write':'new',args.get('edit')||'')
    }else if(link.matches('.brand')){
      e.preventDefault();switchTo('home')
    }
  },true)
  for(const pre of $$('.card .markdown pre',chaptersRoot)){
    const code=pre.querySelector('code');if(!code)continue;
    const wrap=document.createElement('div'),copy=document.createElement('button');
    wrap.className='reader-code';copy.className='reader-copy';copy.type='button';copy.textContent='复制';copy.setAttribute('aria-label','复制代码');
    pre.before(wrap);wrap.append(pre,copy);
    let timer;
    copy.addEventListener('click',async()=>{
      let copied=false;
      try{await navigator.clipboard.writeText(code.textContent);copied=true}catch{}
      if(!copied){
        const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(code);selection.removeAllRanges();selection.addRange(range);
        try{copied=document.execCommand('copy')}catch{}
        if(copied)selection.removeAllRanges();
      }
      copy.textContent=copied?'已复制':'已选中';feedback.textContent=copied?'代码已复制':'已选中代码，可手动复制';
      clearTimeout(timer);timer=setTimeout(()=>{copy.textContent='复制';feedback.textContent=''},1600);
    });
  }
  for(const card of cards){
    const h=$('h3',card),b=document.createElement('button')
    b.textContent=h.textContent;b.onclick=()=>goToCard(card);h.replaceChildren(b)
  }
  for(const input of [searchInput,searchClear,allButton,...typeChips,...tagChips,...[...chapterInfo.values()].map(c=>c.button)]){
    input?.addEventListener(input===searchInput?'input':'click',()=>{if(current!=='home')switchTo('home')},true)
  }
  window.addEventListener('popstate',e=>{
    const {id:entry,section}=anchorParts();
    const key=e.state?.panel||entry||'home';
    const chapter=new URLSearchParams(location.search).get('sec')||'';
    if(key==='editor')openDesk(new URLSearchParams(location.search).get('view')==='arrange'?'arrange':'write','',false);
    else if(readingMode==='flow'&&cardsByNote.has(entry))jumpInFlow(entry,{chapter,push:false,behavior:'instant',section});
    else if(readingMode==='tabs'&&cardsByNote.has(entry)){
      switchTo(entry,false,chapter);
      if(section)jumpToHeading(findCard(entry,state.sec),section,false,'instant');
    }else switchTo(key,false,chapter);
  })
  window.addEventListener('pagehide',()=>{
    try{sessionStorage.setItem('bf.lastPosition',JSON.stringify([current,scrollY]))}catch{}
  })
  for (const link of entryLinks) {
    link.addEventListener('click', event => {
      event.preventDefault();
      const card = cardByEntry.get(link.dataset.entry);
      if (!card) return;
      closeMenu();
      goToCard(card,card.dataset.sec);
    });
  }

  {
    let saved=null;try{saved=JSON.parse(localStorage.getItem('bf.reading'))}catch{}
    const resume=$('#readerStart');
    const last=location.hash||location.search?null:findCard(saved?.id,saved?.sec);
    if(cards.length){
      resume.hidden=false;
      if(last)resume.textContent='继续阅读 · '+$('.card-head h3',last).textContent;
      resume.onclick=()=>{
        const target=last||renderedCards[0];if(!target)return;
        if(last&&readingMode==='flow')jumpInFlow(keyOf(last),{chapter:saved?.sec,offset:Math.max(0,(saved.offset||0)-120)});
        else goToCard(target,last?saved?.sec:undefined);
      };
    }
    const remember=()=>{
      if(!activeCard||activeCard.hidden)return;
      const rect=activeCard.getBoundingClientRect();
      if(rect.top<innerHeight&&rect.bottom>0)localStorage.setItem('bf.reading',JSON.stringify({id:keyOf(activeCard),sec:state.sec,offset:-rect.top}));
    };
    window.addEventListener('pagehide',()=>{try{remember()}catch{}});
    document.addEventListener('visibilitychange',()=>{try{if(document.hidden)remember()}catch{}});
  }
  if (searchInput) searchInput.value = state.q;
  syncControls();
  applyFilters();
  window.addEventListener('scroll', scheduleActive, { passive: true });
  window.addEventListener('resize', scheduleActive);

  if(initialPanel==='write'){current='editor';openDesk(initialFile?(params.get('delete')==='1'?'delete':'edit'):params.get('view')==='arrange'?'arrange':'write',initialFile||'')}
  else if(history.state?.panel==='editor')openDesk()
  else if(readingMode==='flow'&&cardsByNote.has(first)){drawTabs();jumpInFlow(first,{chapter:state.sec,push:false,behavior:'instant',section:firstSection});}
  else {switchTo(cardsByNote.has(first)?first:'home',false);if(firstSection&&cardsByNote.has(first))jumpToHeading(findCard(first,state.sec),firstSection,false,'instant');}
  if(performance.getEntriesByType('navigation')[0]?.type==='reload'){
    try{
      const [id,y]=JSON.parse(sessionStorage.getItem('bf.lastPosition'))
      if(id===current&&!firstSection&&(!first||y>0))window.scrollTo({top:y,behavior:'instant'})
    }catch{}
  }
})();
