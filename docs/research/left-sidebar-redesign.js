((() => {
  
  

  const root = document.documentElement;
  const app = document.getElementById('app');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const lib = $('#lib'), legacy = $('#legacy'), tree = $('#tree'), q = $('#q');
  const menu = $('#menu'), scrim = $('#scrim'), toastEl = $('#toast'), legend = $('#legend');
  const docs = $$('.doc'), groups = $$('.group');
  const totalDocs = docs.length;
  const state = { compare: false, drawer: false, fav: false };
  let toastTimer, menuAnchor = null, composing = false;

  const isNarrow = () => app.clientWidth <= 1050;
  const toast = msg => {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  };

  function setTheme(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    const tool = $('[data-act="theme"]');
    tool.setAttribute('aria-pressed', String(dark));
    $('span', tool).textContent = dark ? '浅色' : '深色';
    $('use', tool).setAttribute('href', dark ? '#i-sun' : '#i-moon');
    $('#themeQuick use').setAttribute('href', dark ? '#i-sun' : '#i-moon');
    $('#themeQuick').setAttribute('aria-label', dark ? '切换浅色主题' : '切换深色主题');
  }

  function updateToggle() {
    const open = isNarrow() ? app.classList.contains('drawer') : app.dataset.collapsed !== 'true';
    $('#tbToggle').setAttribute('aria-expanded', String(open));
    $('#tbToggle').setAttribute('aria-label', open ? '收起导航' : '显示导航');
  }

  function setCollapsed(on) {
    if (on && state.compare) setCompare(false);
    app.dataset.collapsed = on ? 'true' : 'false';
    $('[data-act="collapse"]').setAttribute('aria-pressed', String(on));
    $('[data-act="collapse"] span').textContent = on ? '展开导航' : '收起导航';
    $('#collapseBtn').setAttribute('aria-label', on ? '展开导航' : '收起导航');
    closeMenu(false); updateToggle();
  }

  function setWidth(width, silent) {
    width = String(width);
    $('.stage').dataset.sim = width;
    $$('[data-width]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.width === width)));
    if (Number(width) <= 1050) {
      if (state.compare) setCompare(false);
    } else closeDrawer();
    if (!silent) toast(Number(width) <= 1050 ? '窄窗：点顶栏左侧按钮打开抽屉' : '已切换到 ' + width + ' 宽');
    updateToggle();
  }

  function openDrawer(focus = true) {
    if (!isNarrow() || app.classList.contains('drawer')) return;
    app.classList.add('drawer'); scrim.hidden = false;
    lib.setAttribute('role', 'dialog'); lib.setAttribute('aria-modal', 'true');
    updateToggle(); if (focus) $('#drawerClose').focus({ preventScroll: true });
  }

  function closeDrawer() {
    if (!app.classList.contains('drawer')) return;
    app.classList.remove('drawer'); scrim.hidden = true;
    lib.removeAttribute('role'); lib.removeAttribute('aria-modal');
    updateToggle(); $('#tbToggle').focus({ preventScroll: true });
  }

  function setCompare(on) {
    if (on && isNarrow()) { toast('请先切换到 1100 或 1440 宽'); return; }
    state.compare = on;
    if (on) { setCollapsed(false); closeDrawer(); setAnnotate(false); }
    lib.hidden = on; legacy.hidden = !on;
    $('[data-act="compare"]').setAttribute('aria-pressed', String(on));
    $('[data-act="compare"] span').textContent = on ? '返回方案' : '对比现状';
  }

  function setAnnotate(on) {
    app.classList.toggle('annotate', on);
    $('#legend').hidden = !on;
    $('[data-act="annotate"]').setAttribute('aria-pressed', String(on));
    $('[data-act="annotate"] span:last-child').textContent = on ? '隐藏标注' : '显示标注';
    if (on && !legend.innerHTML) {
      const labels = ['文档库与唯一创建入口', '项目范围与收藏', '搜索', '文件夹树', '文档行（选中虚线）', '底部工具', '收起图标栏', '窄窗抽屉'];
      legend.innerHTML = labels.map((t, i) => `<span><b>${i + 1}</b>${t}</span>`).join('');
    }
  }

  function visibleRows() {
    return $$('.folder,.doc', tree).filter(el => !el.closest('[hidden]') && el.getClientRects().length);
  }

  function normalizeTab() {
    const list = visibleRows(); if (!list.length) return;
    if (!list.some(el => el.tabIndex === 0)) { list.forEach(el => el.tabIndex = -1); list[0].tabIndex = 0; }
  }

  function markField(el, raw, query) {
    el.textContent = raw;
    if (!query) return;
    const at = raw.toLowerCase().indexOf(query);
    if (at < 0) return;
    el.textContent = '';
    el.append(raw.slice(0, at));
    const m = document.createElement('mark');
    m.textContent = raw.slice(at, at + query.length);
    el.append(m, raw.slice(at + query.length));
  }

  function markTitle(d, query) {
    markField($('.dtitle', d), d.dataset.title, query);
    markField($('.dsub', d), d.dataset.sub, query);
  }

  function applyFilter() {
    const query = q.value.trim().toLowerCase();
    const filtering = !!query || state.fav;
    let total = 0;
    for (const g of groups) {
      let count = 0;
      for (const d of $$('.doc', g)) {
        const hay = `${d.dataset.title} ${d.dataset.sub} ${g.dataset.folderName}`.toLowerCase();
        const ok = (!query || hay.includes(query)) && (!state.fav || d.dataset.fav === '1');
        d.hidden = !ok; markTitle(d, query);
        if (ok) { count++; total++; }
      }
      g.hidden = count === 0;
      const c = $('.fcount', g);
      c.textContent = filtering ? count : c.dataset.total;
    }
    if (filtering) $$('.folder', tree).forEach(f => { f.setAttribute('aria-expanded', 'true'); f.nextElementSibling.hidden = false; });
    $('#libCount').textContent = filtering ? total : totalDocs;
    const empty = $('#empty'), message = !total ? state.fav && !query ? '还没有收藏文档' : state.fav ? `没有匹配「${q.value.trim()}」的收藏文档` : query ? `没有匹配「${q.value.trim()}」` : '还没有文档' : '';
    empty.hidden = total > 0;
    empty.textContent = message;
    if (!total && query) {
      const clearEmpty = document.createElement('button');
      clearEmpty.type = 'button'; clearEmpty.className = 'empty-clear'; clearEmpty.textContent = '清除搜索';
      clearEmpty.addEventListener('click', () => { q.value = ''; applyFilter(); q.focus(); });
      empty.append(clearEmpty);
    }
    $('#loadMore').hidden = filtering;
    $('#clearQ').hidden = !query; $('#kbd').hidden = !!query;
    normalizeTab();
  }

  function setFavMode(on) {
    state.fav = on;
    $('#starBtn').setAttribute('aria-pressed', String(on));
    applyFilter();
  }

  function setFav(doc, on) {
    doc.dataset.fav = on ? '1' : '0';
    const star = $('.fav', doc);
    if (on && !star) {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('class', 'ic fav');
      const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      u.setAttribute('href', '#i-star'); s.append(u);
      $('.dtime', doc).before(s);
    } else if (!on && star) star.remove();
  }

  function selectDoc(doc) {
    docs.forEach(d => { d.setAttribute('aria-selected', String(d === doc)); d.tabIndex = -1; });
    doc.tabIndex = 0; doc.focus({ preventScroll: true });
  }

  function toggleFolder(folder, force) {
    const open = force === undefined ? folder.getAttribute('aria-expanded') !== 'true' : force;
    folder.setAttribute('aria-expanded', String(open));
    folder.nextElementSibling.hidden = !open;
  }

  function allFolders(open) { $$('.folder', tree).forEach(f => toggleFolder(f, open)); }

  // tree interaction
  tree.addEventListener('click', e => {
    const d = e.target.closest('.doc');
    if (d) { selectDoc(d); return; }
    const f = e.target.closest('.folder');
    if (f) { toggleFolder(f); f.focus({ preventScroll: true }); }
  });
  tree.addEventListener('focusin', e => {
    const row = e.target.closest('.folder,.doc'); if (!row) return;
    visibleRows().forEach(el => el.tabIndex = -1); row.tabIndex = 0;
  });
  tree.addEventListener('keydown', e => {
    if (e.isComposing || e.keyCode === 229) return;
    const row = e.target.closest('.folder,.doc'); if (!row) return;
    const isDoc = row.classList.contains('doc'), list = visibleRows(), at = list.indexOf(row);
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault(); let next = at;
      if (e.key === 'Home') next = 0; else if (e.key === 'End') next = list.length - 1;
      else next = Math.max(0, Math.min(list.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      list[next].focus({ preventScroll: true });
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (!isDoc) toggleFolder(row, false);
      else { const f = $('.folder', row.closest('.group')); f.focus({ preventScroll: true }); }
      return;
    }
    if (e.key === 'ArrowRight') { if (!isDoc) { e.preventDefault(); toggleFolder(row, true); } return; }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isDoc) selectDoc(row); else toggleFolder(row);
      return;
    }
    if (e.key === 'F2' && isDoc) { e.preventDefault(); toast(`原型：重命名《${row.dataset.title}》`); return; }
    if (e.key === 'Delete' && isDoc) { e.preventDefault(); toast(`原型：把《${row.dataset.title}》移入回收站（需确认）`); return; }
    if (e.key === 'F10' && e.shiftKey) {
      e.preventDefault(); const r = row.getBoundingClientRect();
      openMenu(row, isDoc ? docMenu(row) : folderMenu(row), r.left + 28, r.bottom);
    }
  });

  // menus
  function menuItem(label, fn, opts = {}) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = label;
    if (opts.danger) b.classList.add('danger');
    if (opts.mk) { const k = document.createElement('span'); k.className = 'mk'; k.textContent = opts.mk; b.append(k); }
    b.addEventListener('click', () => { closeMenu(); fn && fn(); });
    return b;
  }

  function openMenu(anchor, items, x, y) {
    closeMenu(false);
    menu.innerHTML = '';
    for (const it of items) {
      if (it.sep) { const s = document.createElement('span'); s.className = 'msep'; menu.append(s); }
      else menu.append(menuItem(it.label, it.fn, it));
    }
    menu.hidden = false; menu.style.left = '0px'; menu.style.top = '0px';
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    let left = x === undefined ? (r ? r.left : 8) : x;
    let top = y === undefined ? (r ? r.bottom + 4 : 8) : y;
    left = Math.max(6, Math.min(left, innerWidth - menu.offsetWidth - 6));
    top = Math.max(6, Math.min(top, innerHeight - menu.offsetHeight - 6));
    menu.style.left = left + 'px'; menu.style.top = top + 'px';
    menuAnchor = anchor || null;
    const first = $('button', menu); first && first.focus({ preventScroll: true });
  }

  function closeMenu(restore = true) {
    if (menu.hidden) return;
    menu.hidden = true; menu.innerHTML = '';
    if (restore && menuAnchor && menuAnchor.isConnected) menuAnchor.focus({ preventScroll: true });
    menuAnchor = null;
  }

  function docMenu(d) {
    return [
      { label: '打开', fn: () => selectDoc(d) },
      { label: '重命名', mk: 'F2', fn: () => toast(`原型：重命名《${d.dataset.title}》`) },
      { label: d.dataset.fav === '1' ? '取消收藏' : '收藏', fn: () => { setFav(d, d.dataset.fav !== '1'); applyFilter(); } },
      { label: '移动到文件夹…', fn: () => toast('原型：选择目标文件夹') },
      { sep: true },
      { label: '移到回收站', danger: true, fn: () => toast('原型：移入回收站（需确认）') }
    ];
  }

  function folderMenu(f) {
    return [
      { label: '重命名文件夹', fn: () => toast('原型：重命名文件夹') },
      { label: '全部展开', fn: () => toggleFolder(f, true) },
      { label: '全部收起', fn: () => toggleFolder(f, false) },
      { sep: true },
      { label: '删除文件夹', danger: true, fn: () => toast('原型：删除文件夹（需确认）') }
    ];
  }

  function projectMenu() {
    return [
      { label: '✓ 未归属内容', fn: () => chooseProject('未归属内容', 'M') },
      { label: 'MosaicMind', fn: () => chooseProject('MosaicMind', 'M') },
      { label: '读书笔记', fn: () => chooseProject('读书笔记', '读') },
      { sep: true },
      { label: '新建项目…', fn: () => toast('原型：打开新建项目') }
    ];
  }

  function chooseProject(name, letter) {
    $('.scope-name').textContent = name; $('.projname').textContent = name;
    $$('.pdot').forEach(el => el.textContent = letter);
    toast('原型：切换到「' + name + '」');
  }

  tree.addEventListener('contextmenu', e => {
    const row = e.target.closest('.doc,.folder'); if (!row) return;
    e.preventDefault();
    openMenu(row, row.classList.contains('doc') ? docMenu(row) : folderMenu(row), e.clientX, e.clientY);
  });

  menu.addEventListener('keydown', e => {
    const bs = $$('button', menu); if (!bs.length) return;
    const at = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length; bs[next].focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault(); e.stopPropagation(); bs[e.key === 'Home' ? 0 : bs.length - 1].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation(); closeMenu();
    }
  });
  document.addEventListener('pointerdown', e => {
    if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('[aria-haspopup="menu"]')) closeMenu(false);
  }, true);
  document.addEventListener('scroll', () => closeMenu(false), true);
  window.addEventListener('resize', () => closeMenu(false));

  // controls
  $('#newBtn').addEventListener('click', e => openMenu(e.currentTarget, [
    { label: '新建文档', mk: 'Ctrl N', fn: () => toast('原型：新建文档') },
    { label: '新建文件夹', fn: () => toast('原型：新建文件夹') },
    { sep: true },
    { label: '导入 Markdown…', fn: () => toast('原型：导入 Markdown') }
  ]));
  $('#moreBtn').addEventListener('click', e => openMenu(e.currentTarget, [
    { label: '全部展开', fn: () => allFolders(true) },
    { label: '全部收起', fn: () => allFolders(false) },
    { sep: true },
    { label: '管理文件夹…', fn: () => toast('原型：管理文件夹') }
  ]));
  $('#scopeBtn').addEventListener('click', e => openMenu(e.currentTarget, projectMenu()));
  $('.projbtn').addEventListener('click', e => openMenu(e.currentTarget, projectMenu()));
  $('#railProj').addEventListener('click', e => openMenu(e.currentTarget, projectMenu()));
  $('#starBtn').addEventListener('click', () => setFavMode($('#starBtn').getAttribute('aria-pressed') !== 'true'));
  $('#clearQ').addEventListener('click', () => { q.value = ''; applyFilter(); q.focus(); });

  q.addEventListener('input', () => { if (!composing) applyFilter(); });
  q.addEventListener('compositionstart', () => composing = true);
  q.addEventListener('compositionend', () => { composing = false; applyFilter(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'Escape' && q.value) { e.preventDefault(); q.value = ''; applyFilter(); }
  });

  $('#loadMore').addEventListener('click', () => toast('原型：继续加载下一页（120 条/页）'));
  $('.foot-link').addEventListener('click', () => toast('原型：打开回收站'));
  $('.foot-ico[data-tip="主题与纸面"]').addEventListener('click', () => toast('原型：打开主题与纸面设置'));
  $$('.qnav button').forEach(b => b.addEventListener('click', () => toast('原型：切换文档导航面板')));
  $('#drawerClose').addEventListener('click', closeDrawer);
  scrim.addEventListener('click', closeDrawer);
  $('#collapseBtn').addEventListener('click', () => setCollapsed(true));
  $('#railLib').addEventListener('click', () => setCollapsed(false));
  $('#railExpand').addEventListener('click', () => setCollapsed(false));
  $('#railNew').addEventListener('click', () => toast('原型：新建文档'));
  $('#railSearch').addEventListener('click', () => { setCollapsed(false); focusSearch(); });
  $('#topSearch').addEventListener('click', () => { if (isNarrow()) openDrawer(); else setCollapsed(false); focusSearch(); });
  $('#themeQuick').addEventListener('click', () => setTheme(root.dataset.theme !== 'dark'));
  $('[data-act="theme"]').addEventListener('click', () => setTheme(root.dataset.theme !== 'dark'));
  $('[data-act="collapse"]').addEventListener('click', () => setCollapsed(app.dataset.collapsed !== 'true'));
  $('[data-act="compare"]').addEventListener('click', () => setCompare(!state.compare));
  $('[data-act="annotate"]').addEventListener('click', () => setAnnotate(!app.classList.contains('annotate')));
  $$('[data-width]').forEach(b => b.addEventListener('click', () => setWidth(b.dataset.width)));

  $('#tbToggle').addEventListener('click', () => {
    if (isNarrow()) app.classList.contains('drawer') ? closeDrawer() : openDrawer();
    else setCollapsed(app.dataset.collapsed !== 'true');
  });

  function focusSearch() {
    if (state.compare) setCompare(false);
    if (isNarrow()) openDrawer(); else setCollapsed(false);
    q.focus(); q.select();
  }

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); closeMenu(false); focusSearch(); return; }
    if (e.key === 'Tab' && app.classList.contains('drawer') && menu.hidden) {
      const list = $$('button,input,[tabindex="0"]', lib).filter(el => !el.disabled && el.getClientRects().length && !el.closest('[hidden]'));
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1], now = document.activeElement;
      if (e.shiftKey && (now === first || !list.includes(now))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (now === last || !list.includes(now))) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.key === 'Escape') {
      if (!menu.hidden) { e.preventDefault(); closeMenu(); return; }
      if (app.classList.contains('drawer')) { e.preventDefault(); closeDrawer(); return; }
      if (q.value) { e.preventDefault(); q.value = ''; applyFilter(); q.focus(); }
    }
  });

  new ResizeObserver(() => {
    if (app.clientWidth > 1050 && app.classList.contains('drawer')) closeDrawer();
    if (app.clientWidth <= 1050 && state.compare) setCompare(false);
    updateToggle();
  }).observe(app);

  // initial state via URL: ?theme=dark&width=760&collapsed=1&compare=1&annotate=1&fav=1&drawer=1&q=侧栏
  const params = new URLSearchParams(location.search);
  setWidth(params.get('width') || '1440', true);
  setTheme(params.get('theme') === 'dark');
  if (params.get('collapsed') === '1') setCollapsed(true);
  if (params.get('compare') === '1') setCompare(true);
  if (params.get('annotate') === '1') setAnnotate(true);
  if (params.get('fav') === '1') setFavMode(true);
  q.value = params.get('q') || '';
  applyFilter();
  if (params.get('drawer') === '1') { openDrawer(false); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }
  normalizeTab(); updateToggle();
}))();
