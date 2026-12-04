'use strict';
(() => {
  const { createBusyLock, createDeckStore, isInsideSafeCorridor, createEdgeDetector } = window.SheetlessDeckCore || {};
  const Cmd = window.SheetlessCommands;
  if (!createBusyLock || !Cmd) return;

  const PIN_KEY = 'sheetless-deck-pin';
  const HINT_KEY = 'sheetless-deck-hint-seen';
  const ZOOM_KEY = 'sheetless-grid-zoom';
  const isDev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  const isWorkbookPage = Boolean(document.getElementById('table'));
  let deckMode = isWorkbookPage ? 'workbook' : 'home';
  let zoom = Math.min(150, Math.max(80, Number(localStorage.getItem(ZOOM_KEY) || 100)));

  let userProfile = {
    name: 'Local workspace',
    givenName: '',
    email: '',
    picture: '',
    accountType: document.documentElement.dataset.account ? 'self' : 'team'
  };

  function timeGreeting() {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  }

  function readPin() {
    try { return localStorage.getItem(PIN_KEY) === '1'; } catch { return false; }
  }
  function writePin(v) {
    try { localStorage.setItem(PIN_KEY, v ? '1' : '0'); } catch {}
  }

  const prefs0 = window.SheetlessAppearance?.get?.() || { deckBehavior: 'auto', font: 'sans', fontSize: 14, density: 'comfortable', focus: false };

  let edgeDetector = null;

  const store = createDeckStore({
    initialBehavior: prefs0.deckBehavior || 'auto',
    initialPinned: readPin(),
    onStateChange: renderDeckState
  });

  const busyLock = createBusyLock({
    safetyTimeoutMs: 45000,
    devLog: isDev,
    onChange: info => {
      store.dispatch({ type: 'LOCK_CHANGE', locked: info.locked, busy: info.busy });
      document.documentElement.dataset.deckBusy = info.busy ? 'true' : 'false';
      document.documentElement.dataset.deckLocked = info.locked ? 'true' : 'false';
    },
    onIdle: () => {
      edgeDetector?.notifyIdle();
    }
  });

  // DOM Scaffolding ---------------------------------------------------------
  const hairline = document.createElement('div');
  hairline.className = 'deckHairline';
  hairline.setAttribute('aria-hidden', 'true');

  const handleBtn = document.createElement('button');
  handleBtn.type = 'button';
  handleBtn.id = 'deckHandle';
  handleBtn.className = 'deckHandle';
  handleBtn.setAttribute('aria-label', 'Open Deck navigation bar');
  handleBtn.title = 'Open menu (F10)';

  const announce = document.createElement('div');
  announce.id = 'deckAnnounce';
  announce.className = 'sr';
  announce.setAttribute('aria-live', 'polite');
  announce.setAttribute('aria-atomic', 'true');

  const deckEl = document.createElement('header');
  deckEl.id = 'sheetlessDeck';
  deckEl.className = 'deckOverlay';
  deckEl.setAttribute('aria-label', 'Workspace Deck navigation');

  // Topic row
  const topicRow = document.createElement('div');
  topicRow.className = 'deckTopicRow';

  const brandBtn = document.createElement('button');
  brandBtn.type = 'button';
  brandBtn.className = 'deckBrand';
  brandBtn.innerHTML = '<span class="deckBrandMark" aria-hidden="true">▦</span><span>Sheetless</span>';
  brandBtn.onclick = () => { if (location.pathname !== '/') location.href = '/'; else closeTopic(); };

  const modeToggle = document.createElement('div');
  modeToggle.className = 'deckModeToggle';
  modeToggle.setAttribute('role', 'group');
  modeToggle.setAttribute('aria-label', 'Deck view mode');
  const wbModeBtn = document.createElement('button');
  wbModeBtn.type = 'button';
  wbModeBtn.textContent = 'Workbook';
  wbModeBtn.onclick = () => setMode('workbook');
  const homeModeBtn = document.createElement('button');
  homeModeBtn.type = 'button';
  homeModeBtn.textContent = 'Home';
  homeModeBtn.onclick = () => setMode('home');
  modeToggle.append(wbModeBtn, homeModeBtn);

  const topicsNav = document.createElement('div');
  topicsNav.className = 'deckTopics';
  topicsNav.setAttribute('role', 'menubar');
  topicsNav.setAttribute('aria-label', 'Deck topics');

  const utilities = document.createElement('div');
  utilities.className = 'deckUtilities';

  // Command search
  const searchWrap = document.createElement('div');
  searchWrap.className = 'deckSearchWrap';
  searchWrap.innerHTML = '<svg class="deckSearchIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>';
  const searchInput = document.createElement('input');
  searchInput.id = 'deckSearch';
  searchInput.type = 'search';
  searchInput.className = 'deckSearchInput';
  searchInput.placeholder = 'Search commands (Ctrl+/)';
  searchInput.setAttribute('aria-label', 'Search commands');
  searchInput.setAttribute('aria-autocomplete', 'list');
  searchInput.setAttribute('aria-controls', 'deckSearchResults');

  const searchResults = document.createElement('div');
  searchResults.id = 'deckSearchResults';
  searchResults.className = 'deckSearchResults';
  searchResults.setAttribute('role', 'listbox');
  searchResults.hidden = true;
  searchWrap.append(searchInput, searchResults);

  const pinBtn = document.createElement('button');
  pinBtn.type = 'button';
  pinBtn.id = 'deckPinBtn';
  pinBtn.className = 'deckIconBtn';
  pinBtn.setAttribute('aria-label', 'Pin Deck navigation');
  pinBtn.title = 'Pin menu open';
  pinBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5M9 3h6l-1 7 3 3v2H7v-2l3-3z"/></svg>';
  pinBtn.onclick = () => togglePin();

  utilities.append(searchWrap, pinBtn);
  topicRow.append(brandBtn, modeToggle, topicsNav, utilities);

  const ribbonHost = document.createElement('div');
  ribbonHost.id = 'deckRibbon';
  ribbonHost.className = 'deckRibbon';
  ribbonHost.hidden = true;

  deckEl.append(topicRow, ribbonHost);

  // Dropdown popover (shared for Font, Theme, Density, Text size)
  const dropdownEl = document.createElement('div');
  dropdownEl.id = 'deckDropdown';
  dropdownEl.className = 'deckDropdown';
  dropdownEl.setAttribute('role', 'menu');
  dropdownEl.hidden = true;

  // Profile Avatar + Popover
  const avatarWrap = document.createElement('div');
  avatarWrap.className = 'deckAvatarWrap';
  const avatarBtn = document.createElement('button');
  avatarBtn.type = 'button';
  avatarBtn.id = 'deckAvatarBtn';
  avatarBtn.className = 'deckAvatarBtn';
  avatarBtn.setAttribute('aria-haspopup', 'menu');
  avatarBtn.setAttribute('aria-expanded', 'false');
  avatarBtn.setAttribute('aria-label', 'Account and quick settings');
  avatarBtn.textContent = 'U';
  avatarWrap.append(avatarBtn);

  const profileMenu = document.createElement('div');
  profileMenu.id = 'deckProfileMenu';
  profileMenu.className = 'deckProfileMenu';
  profileMenu.setAttribute('role', 'menu');
  profileMenu.hidden = true;

  // Discovery Hint
  const hintEl = document.createElement('div');
  hintEl.id = 'deckHint';
  hintEl.className = 'deckHint';
  hintEl.hidden = true;
  hintEl.innerHTML = '<span>Move your cursor to the top edge (or press <kbd>F10</kbd>) to open the menu</span>';
  const hintDismiss = document.createElement('button');
  hintDismiss.type = 'button';
  hintDismiss.textContent = 'Got it';
  hintDismiss.onclick = dismissHint;
  hintEl.append(hintDismiss);

  // Edge indicators & Left Sidebar drawer
  const leftIndicator = document.createElement('div');
  leftIndicator.className = 'edgeIndicator edgeIndicator--left';
  leftIndicator.setAttribute('aria-hidden', 'true');

  const bottomIndicator = document.createElement('div');
  bottomIndicator.className = 'edgeIndicator edgeIndicator--bottom';
  bottomIndicator.setAttribute('aria-hidden', 'true');

  const leftDrawer = document.createElement('aside');
  leftDrawer.id = 'edgeLeftDrawer';
  leftDrawer.className = 'edgeDrawer edgeDrawer--left';
  leftDrawer.setAttribute('aria-label', 'Quick workspace switcher');

  function buildLeftDrawer() {
    leftDrawer.innerHTML = '<h3>Workspace</h3>';
    const items = [
      ['Workbook grid', () => { if (location.pathname !== '/') location.href = '/'; }],
      ['Saved projects', () => document.getElementById('projects')?.click()],
      ['Automation recipes', () => document.getElementById('recipes')?.click()],
      ['Excel formula editor', () => document.getElementById('excelOpen')?.click()],
      ['Business intelligence', () => { location.href = '/business.html'; }],
      ['Appearance & comfort', () => window.SheetlessAppearance?.openDrawer()]
    ];
    for (const [label, fn] of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.onclick = () => {
        leftDrawer.dataset.open = 'false';
        fn();
      };
      leftDrawer.append(b);
    }
  }
  buildLeftDrawer();

  document.body.append(
    hairline,
    handleBtn,
    announce,
    deckEl,
    dropdownEl,
    avatarWrap,
    profileMenu,
    hintEl,
    leftIndicator,
    bottomIndicator,
    leftDrawer
  );
  document.documentElement.dataset.deckReady = 'true';

  // Context & Entitlements --------------------------------------------------
  function getContext() {
    const prefs = window.SheetlessAppearance?.get?.() || prefs0;
    const effectiveTheme = window.SheetlessAppearance?.getEffectiveTheme?.() || 'light';
    const entitlements = window.SheetlessEntitlements.getEntitlements(userProfile.accountType);
    const hasSheet = typeof state !== 'undefined' && state.sheet;
    const hasRows = Boolean(hasSheet && state.sheet.rows?.length);
    const activeColIsText = Boolean(hasSheet && state.sheet.types?.some(t => t === 'text'));
    return {
      isWorkbookPage,
      user: userProfile,
      entitlements,
      prefs,
      effectiveTheme,
      zoom,
      hasRows,
      activeColIsText,
      canUndo: Boolean(document.getElementById('undo') && !document.getElementById('undo').disabled),
      canRedo: Boolean(document.getElementById('redo') && !document.getElementById('redo').disabled),
      hasClipboardOrPaste: hasRows || Boolean(navigator.clipboard?.readText),
      gridlinesOn: document.getElementById('gridlines')?.getAttribute('aria-pressed') !== 'false',
      studioOpen: document.getElementById('studioPanel') ? !document.getElementById('studioPanel').hidden : false
    };
  }

  // Lazy-Rendered Ribbon Cache ----------------------------------------------
  const renderedPanels = new Map();
  let activeDropdownCmd = null;

  function closeDropdown() {
    if (dropdownEl.hidden) return;
    dropdownEl.hidden = true;
    dropdownEl.replaceChildren();
    activeDropdownCmd = null;
    busyLock.unlock('dropdown');
  }

  function openDropdown(cmd, anchorBtn) {
    if (activeDropdownCmd === cmd.id && !dropdownEl.hidden) {
      closeDropdown();
      return;
    }
    closeDropdown();
    const ctx = getContext();
    dropdownEl.replaceChildren();
    for (const opt of cmd.dropdown || []) {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');
      const currentVal = cmd.id === 'home.font' ? ctx.prefs.font
        : cmd.id === 'home.fontSize' ? String(ctx.prefs.fontSize)
        : cmd.id === 'layout.theme' ? ctx.effectiveTheme
        : cmd.id === 'layout.density' ? ctx.prefs.density
        : '';
      item.setAttribute('aria-checked', String(currentVal === opt.id));
      item.textContent = opt.label;
      if (currentVal === opt.id) item.append(Object.assign(document.createElement('span'), { textContent: '✓' }));
      item.onpointerenter = () => cmd.preview?.(opt.id, ctx);
      item.onpointerleave = () => cmd.clearPreview?.(getContext());
      item.onclick = () => {
        cmd.run(getContext(), opt.id);
        closeDropdown();
        syncCommandButtons();
      };
      dropdownEl.append(item);
    }
    const r = anchorBtn.getBoundingClientRect();
    dropdownEl.hidden = false;
    dropdownEl.style.top = Math.min(window.innerHeight - 240, r.bottom + 4) + 'px';
    dropdownEl.style.left = Math.min(window.innerWidth - 190, Math.max(8, r.left)) + 'px';
    activeDropdownCmd = cmd.id;
    busyLock.lock('dropdown', { reason: 'Ribbon dropdown: ' + cmd.label });
  }

  function createCommandButton(cmd) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'deckCmdBtn';
    btn.dataset.cmdId = cmd.id;
    btn.setAttribute('role', 'menuitem');
    btn.innerHTML = Cmd.iconMarkup(cmd.icon) + '<span class="deckCmdLabel">' + cmd.label + '</span>';

    if (cmd.valueLabel) {
      const val = document.createElement('span');
      val.className = 'deckCmdVal';
      btn.append(val);
    }
    if (cmd.dropdown) {
      btn.setAttribute('aria-haspopup', 'menu');
    }

    const lockIcon = document.createElement('span');
    lockIcon.className = 'deckLockTag';
    lockIcon.hidden = true;
    lockIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
    btn.append(lockIcon);

    btn.onclick = () => executeCommand(cmd, btn);
    return btn;
  }

  function executeCommand(cmd, anchorBtn) {
    const ctx = getContext();
    if (cmd.entitlement && !ctx.entitlements.canUse(cmd.entitlement)) {
      window.SheetlessAppearance?.toast('Available for Team accounts. Upgrade to unlock ' + cmd.label + '.', {
        title: 'Team feature locked',
        tone: 'warning'
      });
      return;
    }
    if (!cmd.enabled(ctx)) {
      window.SheetlessAppearance?.toast(cmd.disabledReason?.(ctx) || 'Command is unavailable right now.', { tone: 'info' });
      return;
    }
    if (cmd.dropdown && anchorBtn) {
      openDropdown(cmd, anchorBtn);
      return;
    }
    closeDropdown();
    const res = cmd.run(ctx);
    if (res && typeof res.then === 'function') {
      busyLock.withLock('cmd:' + cmd.id, () => res).finally(syncCommandButtons);
    } else {
      setTimeout(syncCommandButtons, 0);
    }
  }

  function getOrBuildPanel(topic) {
    if (renderedPanels.has(topic)) return renderedPanels.get(topic);
    const panel = document.createElement('div');
    panel.className = 'deckRibbonPanel';
    panel.dataset.topic = topic;
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', topic + ' commands');

    const cmds = Cmd.byTopic(topic);
    const groups = new Map();
    for (const c of cmds) {
      if (!groups.has(c.group)) groups.set(c.group, []);
      groups.get(c.group).push(c);
    }
    for (const [groupName, items] of groups) {
      const grp = document.createElement('div');
      grp.className = 'deckGroup';
      const row = document.createElement('div');
      row.className = 'deckGroupItems';
      for (const c of items) row.append(createCommandButton(c));
      const lbl = document.createElement('small');
      lbl.className = 'deckGroupLabel';
      lbl.textContent = groupName;
      grp.append(row, lbl);
      panel.append(grp);
    }
    renderedPanels.set(topic, panel);
    ribbonHost.append(panel);
    return panel;
  }

  function syncCommandButtons() {
    const ctx = getContext();
    // Sync topic buttons (Home mode locks, expanded states)
    topicsNav.querySelectorAll('.deckTopicBtn').forEach(btn => {
      const topic = btn.dataset.topic;
      const expanded = store.getState().activeTopic === topic;
      btn.setAttribute('aria-expanded', String(expanded));
      const cmds = Cmd.byTopic(topic);
      const lockedTopic = cmds.length > 0 && cmds.every(c => c.entitlement && !ctx.entitlements.canUse(c.entitlement));
      const lockBadge = btn.querySelector('.deckLockTag');
      if (lockBadge) lockBadge.hidden = !lockedTopic;
      if (lockedTopic) btn.title = 'Available for Team accounts';
    });

    // Sync visible ribbon buttons
    ribbonHost.querySelectorAll('.deckCmdBtn').forEach(btn => {
      const cmd = Cmd.COMMANDS.find(c => c.id === btn.dataset.cmdId);
      if (!cmd) return;
      const entLocked = Boolean(cmd.entitlement && !ctx.entitlements.canUse(cmd.entitlement));
      const enabled = entLocked ? true : cmd.enabled(ctx);
      btn.disabled = !enabled;
      const lockBadge = btn.querySelector('.deckLockTag');
      if (lockBadge) lockBadge.hidden = !entLocked;
      if (cmd.isToggle) btn.setAttribute('aria-pressed', String(Boolean(cmd.active?.(ctx))));
      if (cmd.valueLabel) {
        const val = btn.querySelector('.deckCmdVal');
        if (val) val.textContent = cmd.valueLabel(ctx);
      }
      const sc = cmd.shortcut ? ' (' + cmd.shortcut + ')' : '';
      btn.title = entLocked
        ? cmd.label + ' — Available for Team accounts'
        : (!enabled && cmd.disabledReason ? cmd.label + ' — ' + cmd.disabledReason(ctx) : cmd.label + sc + ' — ' + cmd.description);
    });
  }

  function buildTopicButtons() {
    topicsNav.replaceChildren();
    const list = deckMode === 'home' ? Cmd.HOME_TOPICS : Cmd.WORKBOOK_TOPICS;
    wbModeBtn.setAttribute('aria-pressed', String(deckMode === 'workbook'));
    homeModeBtn.setAttribute('aria-pressed', String(deckMode === 'home'));
    for (const topic of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'deckTopicBtn';
      btn.dataset.topic = topic;
      btn.setAttribute('role', 'menuitem');
      btn.setAttribute('aria-haspopup', 'true');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = '<span>' + topic + '</span><span class="deckLockTag" hidden aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>';

      let topicHoverTimer = 0;
      btn.onpointerenter = () => {
        if (window.matchMedia('(hover: none)').matches) return;
        clearTimeout(topicHoverTimer);
        topicHoverTimer = setTimeout(() => {
          if (store.getState().state !== 'collapsed') openTopic(topic);
        }, 70);
      };
      btn.onpointerleave = () => clearTimeout(topicHoverTimer);
      btn.onclick = () => {
        if (store.getState().activeTopic === topic) closeTopic();
        else openTopic(topic);
      };
      topicsNav.append(btn);
    }
    syncCommandButtons();
  }

  // State Rendering ---------------------------------------------------------
  function renderDeckState(next, prev) {
    const root = document.documentElement;
    root.dataset.deckState = next.state;
    root.dataset.deckBehavior = next.behavior;
    pinBtn.setAttribute('aria-pressed', String(next.pinned || next.behavior === 'always'));
    pinBtn.title = next.pinned ? 'Unpin menu' : 'Pin menu open';

    if (next.activeTopic) {
      ribbonHost.hidden = false;
      getOrBuildPanel(next.activeTopic);
      for (const [t, p] of renderedPanels) p.hidden = t !== next.activeTopic;
    } else {
      ribbonHost.hidden = true;
      closeDropdown();
    }

    syncCommandButtons();
    const isOpen = next.state !== 'collapsed';
    edgeDetector?.syncState(isOpen);

    if (isOpen && localStorage.getItem(HINT_KEY) !== '1') {
      dismissHint();
    }
    if (prev && prev.state !== next.state) {
      announce.textContent = next.state === 'collapsed'
        ? 'Menu bar collapsed'
        : next.state === 'pinned'
          ? 'Menu bar pinned open'
          : next.activeTopic
            ? next.activeTopic + ' ribbon expanded'
            : 'Menu bar opened';
    }
  }

  function reveal() {
    store.dispatch({ type: 'REVEAL' });
  }
  function openTopic(topic) {
    store.dispatch({ type: 'OPEN_TOPIC', topic });
  }
  function closeTopic() {
    store.dispatch({ type: 'CLOSE_TOPIC' });
  }
  function collapse() {
    closeDropdown();
    closeProfileMenu();
    closeSearchResults();
    edgeDetector?.cancelReveal?.();
    if (deckEl.contains(document.activeElement)) {
      busyLock.unlock('deck-focus');
      document.querySelector('.grid, main')?.focus?.({ preventScroll: true });
    }
    store.dispatch({ type: 'COLLAPSE' });
  }
  function togglePin() {
    const next = !store.getState().pinned;
    writePin(next);
    store.dispatch({ type: 'SET_PIN', pinned: next });
  }
  function setMode(mode) {
    deckMode = mode === 'home' ? 'home' : 'workbook';
    closeTopic();
    buildTopicButtons();
  }

  // Search Box Logic --------------------------------------------------------
  function closeSearchResults() {
    searchResults.hidden = true;
    searchResults.replaceChildren();
    busyLock.unlock('search');
  }

  function renderSearchResults(q) {
    const matches = Cmd.search(q);
    if (!q.trim()) {
      closeSearchResults();
      return;
    }
    busyLock.lock('search', { reason: 'Command search active' });
    searchResults.replaceChildren();
    const ctx = getContext();
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.style.padding = '8px 10px';
      empty.style.color = 'var(--text-muted)';
      empty.style.fontSize = '12.5px';
      empty.textContent = 'No matching commands';
      searchResults.append(empty);
    } else {
      for (const cmd of matches.slice(0, 10)) {
        const entLocked = Boolean(cmd.entitlement && !ctx.entitlements.canUse(cmd.entitlement));
        const enabled = entLocked || cmd.enabled(ctx);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'deckSearchItem';
        btn.setAttribute('role', 'option');
        btn.disabled = !enabled;
        btn.innerHTML = Cmd.iconMarkup(cmd.icon) + '<span>' + cmd.label + '</span><span class="deckSearchMeta">' + (entLocked ? 'Team' : cmd.topic) + '</span>';
        btn.onclick = () => {
          closeSearchResults();
          searchInput.value = '';
          executeCommand(cmd);
        };
        searchResults.append(btn);
      }
    }
    searchResults.hidden = false;
  }

  searchInput.addEventListener('input', () => renderSearchResults(searchInput.value));
  searchInput.addEventListener('focus', () => {
    busyLock.lock('search-focus', { reason: 'Search input focused' });
    if (searchInput.value.trim()) renderSearchResults(searchInput.value);
  });
  searchInput.addEventListener('blur', () => {
    busyLock.unlock('search-focus');
    setTimeout(() => {
      if (!searchWrap.contains(document.activeElement)) closeSearchResults();
    }, 150);
  });
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const first = searchResults.querySelector('.deckSearchItem:not(:disabled)');
      if (first) { e.preventDefault(); first.click(); }
    } else if (e.key === 'Escape') {
      closeSearchResults();
      searchInput.blur();
    }
  });

  // Profile Avatar & Greeting Menu ------------------------------------------
  let profileHoverTimer = 0;

  function renderProfileMenu() {
    const ent = window.SheetlessEntitlements.getEntitlements(userProfile.accountType);
    const greetName = userProfile.givenName || userProfile.name || 'there';
    const isPinned = store.getState().pinned;

    profileMenu.replaceChildren();
    const head = document.createElement('div');
    head.className = 'deckProfileHead';
    const g = document.createElement('span');
    g.className = 'deckGreeting';
    g.textContent = timeGreeting() + ', ' + greetName;
    const nm = document.createElement('strong');
    nm.textContent = userProfile.name || 'Preview account';
    head.append(g, nm);
    if (userProfile.email) {
      const em = document.createElement('small');
      em.textContent = userProfile.email;
      head.append(em);
    }
    const tier = document.createElement('span');
    tier.className = 'deckTierBadge';
    tier.textContent = ent.label;
    head.append(tier);

    const acts = document.createElement('div');
    acts.className = 'deckProfileActions';
    const addAct = (label, fn, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      if (cls) b.className = cls;
      b.textContent = label;
      b.onclick = () => { closeProfileMenu(); fn(); };
      acts.append(b);
    };
    addAct('Appearance & comfort', () => window.SheetlessAppearance?.openDrawer(avatarBtn));
    addAct(isPinned ? 'Unpin menu bar' : 'Pin menu bar', () => togglePin());
    addAct('Workspace settings', () => {
      const sCmd = Cmd.COMMANDS.find(c => c.id === 'hub.settings');
      if (sCmd) executeCommand(sCmd);
    });

    if (document.documentElement.dataset.account) {
      addAct('Sign out', async () => {
        try {
          await fetch('/api/auth/logout', { method: 'POST', cache: 'no-store' });
        } finally {
          window.top.location.replace('/login?returnTo=' + encodeURIComponent(location.pathname + location.search));
        }
      }, 'deckSignOut');
    }

    profileMenu.append(head, acts);
  }

  function updateAvatarVisual() {
    if (userProfile.picture) {
      avatarBtn.innerHTML = '<img src="' + userProfile.picture.replace(/"/g, '&quot;') + '" alt="" class="no-dim">';
    } else {
      const initials = (userProfile.givenName || userProfile.name || 'U').trim().slice(0, 1).toUpperCase();
      avatarBtn.textContent = initials || 'U';
    }
    avatarBtn.title = (userProfile.name || 'Account') + ' (' + window.SheetlessEntitlements.getEntitlements(userProfile.accountType).label + ')';
  }

  function openProfileMenu() {
    renderProfileMenu();
    profileMenu.hidden = false;
    avatarBtn.setAttribute('aria-expanded', 'true');
    busyLock.lock('profile-menu', { reason: 'Profile menu open' });
  }

  function closeProfileMenu() {
    if (profileMenu.hidden) return;
    profileMenu.hidden = true;
    avatarBtn.setAttribute('aria-expanded', 'false');
    busyLock.unlock('profile-menu');
  }

  avatarBtn.onclick = () => {
    if (profileMenu.hidden) openProfileMenu();
    else closeProfileMenu();
  };
  avatarWrap.onpointerenter = () => {
    if (window.matchMedia('(hover: none)').matches) return;
    clearTimeout(profileHoverTimer);
    profileHoverTimer = setTimeout(() => { if (profileMenu.hidden) openProfileMenu(); }, 180);
  };
  avatarWrap.onpointerleave = () => {
    clearTimeout(profileHoverTimer);
    profileHoverTimer = setTimeout(() => {
      if (!profileMenu.matches(':hover') && !avatarWrap.matches(':hover')) closeProfileMenu();
    }, 320);
  };
  profileMenu.onpointerleave = () => {
    clearTimeout(profileHoverTimer);
    profileHoverTimer = setTimeout(() => {
      if (!profileMenu.matches(':hover') && !avatarWrap.matches(':hover')) closeProfileMenu();
    }, 320);
  };

  // Discovery Hint ----------------------------------------------------------
  function dismissHint() {
    hintEl.hidden = true;
    try { localStorage.setItem(HINT_KEY, '1'); } catch {}
  }
  function showHint() {
    if (store.getState().state === 'collapsed') hintEl.hidden = false;
  }
  if (localStorage.getItem(HINT_KEY) !== '1' && store.getState().state === 'collapsed') {
    setTimeout(showHint, 800);
  }

  // Edge Detectors (Top Deck + Left + Bottom + Right) -----------------------
  edgeDetector = createEdgeDetector({
    edge: 'top',
    hotSize: 10,
    proximitySize: 38,
    intentDelayMs: 110,
    graceDelayMs: 520,
    isInsideSurface: target => Boolean(
      store.getState().state !== 'collapsed' &&
      !document.getElementById('excelFrame') &&
      target instanceof Element &&
      (deckEl.contains(target) || dropdownEl.contains(target) || profileMenu.contains(target))
    ),
    isLocked: () => busyLock.isLocked(),
    isSafeCorridor: (prevPt, currPt) => {
      if (ribbonHost.hidden) return false;
      return isInsideSafeCorridor(prevPt, currPt, ribbonHost.getBoundingClientRect(), 18);
    },
    onProximity: near => {
      document.documentElement.dataset.deckNear = near ? 'true' : 'false';
    },
    onReveal: reveal,
    onHide: collapse
  });

  // Left edge switcher
  createEdgeDetector({
    edge: 'left',
    hotSize: 10,
    proximitySize: 32,
    intentDelayMs: 110,
    graceDelayMs: 480,
    isInsideSurface: target => target instanceof Element && leftDrawer.contains(target),
    isLocked: () => busyLock.isLocked(),
    onProximity: near => { leftIndicator.dataset.near = near ? 'true' : 'false'; },
    onReveal: () => { leftDrawer.dataset.open = 'true'; },
    onHide: () => { leftDrawer.dataset.open = 'false'; }
  });

  // Bottom status bar edge
  createEdgeDetector({
    edge: 'bottom',
    hotSize: 10,
    proximitySize: 32,
    intentDelayMs: 110,
    graceDelayMs: 520,
    isInsideSurface: target => target instanceof Element && Boolean(target.closest('footer')),
    isLocked: () => busyLock.isLocked(),
    onProximity: near => { bottomIndicator.dataset.near = near ? 'true' : 'false'; },
    onReveal: () => { document.documentElement.dataset.edgeBottom = 'true'; },
    onHide: () => { document.documentElement.dataset.edgeBottom = 'false'; }
  });

  // Right edge Command Studio peek when hidden
  if (isWorkbookPage) {
    let rightAutoOpened = false;
    createEdgeDetector({
      edge: 'right',
      hotSize: 10,
      proximitySize: 32,
      intentDelayMs: 120,
      graceDelayMs: 520,
      isInsideSurface: target => target instanceof Element && Boolean(target.closest('#studioPanel')),
      isLocked: () => busyLock.isLocked() || document.activeElement?.closest?.('#studioPanel'),
      onReveal: () => {
        const panel = document.getElementById('studioPanel');
        if (panel?.hidden) {
          rightAutoOpened = true;
          document.getElementById('toggleStudio')?.click();
        }
      },
      onHide: () => {
        if (rightAutoOpened) {
          rightAutoOpened = false;
          const panel = document.getElementById('studioPanel');
          if (panel && !panel.hidden) document.getElementById('hideStudio')?.click();
        }
      }
    });
  }

  // Automatic Locks (Focus, Dialogs, Touch Outside, Drag, Tasks) ------------
  deckEl.addEventListener('focusin', () => {
    busyLock.lock('deck-focus', { reason: 'Keyboard focus inside Deck' });
    reveal();
  });
  deckEl.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!deckEl.contains(document.activeElement) && !dropdownEl.contains(document.activeElement)) {
        busyLock.unlock('deck-focus');
      }
    }, 0);
  });

  // Lock whenever any <dialog open> is shown on the page
  const syncDialogLock = () => {
    const openDialogs = document.querySelectorAll('dialog[open]');
    if (openDialogs.length) busyLock.lock('modal-open', { reason: 'Dialog open', timeout: false });
    else busyLock.unlock('modal-open');
  };
  const dialogObserver = new MutationObserver(syncDialogLock);
  dialogObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  syncDialogLock();

  // Touch handle tap & swipe-down
  let touchStartY = null;
  handleBtn.onclick = () => {
    if (store.getState().state === 'collapsed') reveal();
    else collapse();
  };
  document.addEventListener('touchstart', e => {
    if (e.touches[0]?.clientY <= 24) touchStartY = e.touches[0].clientY;
    else {
      touchStartY = null;
      const t = e.target;
      if (t instanceof Element && !deckEl.contains(t) && !dropdownEl.contains(t) && !profileMenu.contains(t) && !handleBtn.contains(t)) {
        closeDropdown();
        closeProfileMenu();
        if (store.getState().state !== 'collapsed' && !busyLock.isLocked()) collapse();
      }
    }
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (touchStartY !== null && e.touches[0]?.clientY - touchStartY > 18) {
      touchStartY = null;
      reveal();
    }
  }, { passive: true });

  // Global outside pointer click closes popovers
  document.addEventListener('pointerdown', e => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (!dropdownEl.contains(t) && !t.closest('.deckCmdBtn')) closeDropdown();
    if (!profileMenu.contains(t) && !avatarWrap.contains(t)) closeProfileMenu();
    if (!searchWrap.contains(t)) closeSearchResults();
  });

  // Keyboard Navigation (F10, Alt tap, Ctrl+/, Alt+Q, Esc, Arrows) ----------
  let altTapOnly = false;
  document.addEventListener('keydown', e => {
    if (e.key === 'Alt') altTapOnly = true;
    else altTapOnly = false;

    if (e.key === 'F10' && !e.shiftKey) {
      e.preventDefault();
      if (store.getState().state === 'collapsed') {
        reveal();
        topicsNav.querySelector('.deckTopicBtn')?.focus();
      } else {
        collapse();
      }
      return;
    }

    if (((e.ctrlKey || e.metaKey) && e.key === '/') || (e.altKey && e.key.toLowerCase() === 'q')) {
      e.preventDefault();
      reveal();
      searchInput.focus();
      return;
    }

    if (e.key === 'Escape') {
      if (!dropdownEl.hidden) { closeDropdown(); return; }
      if (!profileMenu.hidden) { closeProfileMenu(); return; }
      if (!searchResults.hidden) { closeSearchResults(); return; }
      if (store.getState().activeTopic) {
        store.dispatch({ type: 'ESCAPE' });
        return;
      }
      if (store.getState().state !== 'collapsed') {
        if (deckEl.contains(document.activeElement)) {
          busyLock.unlock('deck-focus');
          document.querySelector('.grid, main')?.focus?.({ preventScroll: true });
        }
        store.dispatch({ type: 'ESCAPE' });
      }
      return;
    }

    // Arrow navigation inside Deck topics/ribbon
    if (deckEl.contains(document.activeElement)) {
      const topicBtns = Array.from(topicsNav.querySelectorAll('.deckTopicBtn'));
      const curTopicIdx = topicBtns.indexOf(document.activeElement);
      if (curTopicIdx >= 0) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          topicBtns[(curTopicIdx + 1) % topicBtns.length]?.focus();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          topicBtns[(curTopicIdx - 1 + topicBtns.length) % topicBtns.length]?.focus();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          const t = topicBtns[curTopicIdx].dataset.topic;
          openTopic(t);
          ribbonHost.querySelector('.deckRibbonPanel:not([hidden]) .deckCmdBtn:not(:disabled)')?.focus();
        }
      } else if (document.activeElement?.classList.contains('deckCmdBtn')) {
        const panel = document.activeElement.closest('.deckRibbonPanel');
        const cmds = panel ? Array.from(panel.querySelectorAll('.deckCmdBtn:not(:disabled)')) : [];
        const idx = cmds.indexOf(document.activeElement);
        if (idx >= 0) {
          if (e.key === 'ArrowRight') { e.preventDefault(); cmds[(idx + 1) % cmds.length]?.focus(); }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); cmds[(idx - 1 + cmds.length) % cmds.length]?.focus(); }
          else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const t = panel.dataset.topic;
            topicsNav.querySelector('.deckTopicBtn[data-topic="' + t + '"]')?.focus();
          }
        }
      }
    }
  });

  document.addEventListener('keyup', e => {
    if (e.key === 'Alt' && altTapOnly) {
      altTapOnly = false;
      if (store.getState().state === 'collapsed') {
        reveal();
        topicsNav.querySelector('.deckTopicBtn')?.focus();
      } else {
        collapse();
      }
    }
  });

  // Zoom Helper -------------------------------------------------------------
  function setZoom(nextZoom) {
    zoom = Math.min(150, Math.max(80, Math.round(nextZoom)));
    try { localStorage.setItem(ZOOM_KEY, String(zoom)); } catch {}
    const table = document.getElementById('table');
    if (table) table.style.fontSize = (13.5 * zoom / 100).toFixed(2) + 'px';
    syncCommandButtons();
  }
  function adjustZoom(delta) { setZoom(zoom + delta); }
  setZoom(zoom);

  // Sync with Appearance changes, Workbook events, & Download locks ---------
  window.addEventListener('sheetless:appearance', e => {
    const behavior = e.detail?.prefs?.deckBehavior;
    if (behavior) store.dispatch({ type: 'SET_BEHAVIOR', behavior });
    syncCommandButtons();
  });

  // Wrap ExcelDownload.deliver so Excel downloads automatically lock & show busy bar
  if (window.ExcelDownload?.deliver) {
    const origDeliver = window.ExcelDownload.deliver;
    window.ExcelDownload.deliver = (control, make, direct) =>
      busyLock.withLock('excel-download', () => origDeliver(control, make, direct));
  }

  // Hydrate authenticated user profile (name, picture, accountType)
  async function loadProfile() {
    try {
      if (document.documentElement.dataset.account) {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.user) {
            userProfile = {
              name: data.user.name || data.user.email || 'Account',
              givenName: data.user.givenName || '',
              email: data.user.email || '',
              picture: data.user.picture || '',
              accountType: data.user.accountType || 'self'
            };
            document.documentElement.dataset.accountType = window.SheetlessEntitlements.normalizeAccountType(userProfile.accountType, 'self');
            updateAvatarVisual();
            syncCommandButtons();
            return;
          }
        }
      }
      if (typeof window.api === 'function') {
        const me = await window.api('me');
        if (me) {
          userProfile = {
            name: me.name || 'Preview account',
            givenName: me.givenName || '',
            email: me.email || '',
            picture: me.picture || '',
            accountType: me.accountType || (me.local || me.staticMode ? 'team' : 'self')
          };
        }
      }
    } catch { /* fallback to defaults */ }
    document.documentElement.dataset.accountType = window.SheetlessEntitlements.normalizeAccountType(userProfile.accountType, 'team');
    updateAvatarVisual();
    syncCommandButtons();
  }

  // Fullscreen edge helper
  document.addEventListener('fullscreenchange', () => {
    const fs = Boolean(document.fullscreenElement);
    document.documentElement.dataset.fullscreen = fs ? 'true' : 'false';
    if (fs) {
      window.SheetlessAppearance?.toast('Press F10 or move near top edge for Deck navigation.', { tone: 'info', duration: 3000 });
    }
    syncCommandButtons();
  });

  buildTopicButtons();
  renderDeckState(store.getState(), null);
  updateAvatarVisual();
  loadProfile();

  window.SheetlessDeck = {
    lock: (id, opts) => busyLock.lock(id, opts),
    unlock: id => busyLock.unlock(id),
    acquire: (reason, opts) => busyLock.acquire(reason, opts),
    withLock: (reason, fn, opts) => busyLock.withLock(reason, fn, opts),
    isLocked: () => busyLock.isLocked(),
    reveal,
    collapse,
    openTopic,
    closeTopic,
    togglePin,
    setMode,
    focusSearch: () => { reveal(); searchInput.focus(); },
    sync: syncCommandButtons,
    setZoom,
    adjustZoom,
    showHint,
    getState: () => store.getState(),
    getContext
  };
})();
