(() => {

  // The compact menu is also used at tablet widths and higher browser zoom.
  const compactNav = matchMedia('(max-width: 1160px)');
  const menu = document.querySelector('.navbar-content .navbar-bar');
  const drawer = document.querySelector('.navbar-drawer');
  if (menu && drawer) {
    drawer.id ||= 'bf-site-navigation';
    menu.setAttribute('role','button');
    menu.tabIndex = 0;
    menu.setAttribute('aria-controls',drawer.id);
    const opened = () => document.body.classList.contains('navbar-drawer-show');
    const syncMenu = () => {
      menu.setAttribute('aria-expanded',String(opened()));
      menu.setAttribute('aria-label',opened()?'关闭导航':'打开导航');
      drawer.inert = !opened();
    };
    const closeMenu = () => {document.body.classList.remove('navbar-drawer-show');syncMenu();};
    menu.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();menu.click();}
    });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&opened()){closeMenu();menu.focus({preventScroll:true});}
    });
    compactNav.addEventListener('change',event=>{if(!event.matches)closeMenu();});
    new MutationObserver(syncMenu).observe(document.body,{attributes:true,attributeFilter:['class']});
    syncMenu();
  }

  function configureResume() {
    const entries = [...document.querySelectorAll('[data-bf-resume]')];
    if (!entries.length) return;
    let item;
    try { item = JSON.parse(localStorage.getItem('bf.reading')); } catch { return; }
    if (!item || typeof item.id !== 'string' || !/^note-[a-f0-9]+(?:-\d+)?$/i.test(item.id)) return;
    const section = typeof item.sec === 'string' ? '/' + encodeURIComponent(item.sec) : '';
    entries.forEach(a => {a.href = '/docs/#' + item.id + section;});
    const label = document.querySelector('[data-bf-resume-label]');
    if (label && !label.dataset.resumeReady) {
      label.firstChild.nodeValue = '继续上次阅读 ';
      label.dataset.resumeReady = 'true';
    }
  }
  configureResume();
  window.addEventListener('pageshow', configureResume);
  document.addEventListener('swup:page:view', configureResume);
  document.addEventListener('pointerover', event => {
    if (event.target instanceof Element && event.target.closest('[data-bf-resume]')) configureResume();
  });
  document.addEventListener('focusin', event => {
    if (event.target instanceof Element && event.target.closest('[data-bf-resume]')) configureResume();
  });

})();
