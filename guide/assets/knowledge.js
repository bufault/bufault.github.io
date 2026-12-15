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
    if (next !== current) history.replaceState(null, '', next);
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
    if (spyLocked) return;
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

  const goToCard = card => {
    if (!card || card.hidden) return;
    if (state.sec && state.sec !== card.dataset.sec) {
      state.sec = card.dataset.sec;
      manualFolds.clear();
      syncControls();
      applyFilters();
    }
    writeUrl(`#${card.id}`);
    lockSpy(card);
    card.scrollIntoView({ behavior: smoothBehavior, block: 'start' });
    flashCard(card, 260);
  };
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
        if(last.hidden){location.href=location.pathname+'#'+last.id;return}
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

  if (location.hash) {
    const card = cardById.get(location.hash.slice(1));
    if (card && !card.hidden) {
      setTimeout(() => {
        lockSpy(card);
        card.scrollIntoView({ block: 'start' });
        flashCard(card, 100);
      }, 0);
    } else {
      writeUrl('');
      scheduleActive();
    }
  } else {
    scheduleActive();
  }
})();
