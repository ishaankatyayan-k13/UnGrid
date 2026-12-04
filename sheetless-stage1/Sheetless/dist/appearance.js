'use strict';
(() => {
  const STORAGE_KEY = 'sheetless-appearance-v1';
  const CHANNEL_NAME = 'sheetless-appearance';
  const LEGACY_THEME_KEY = 'sheetless-theme';
  const LEGACY_FONT_KEY = 'sheetless-font';

  const THEMES = ['light', 'gray', 'dark', 'sepia', 'high-contrast'];
  const CYCLE_THEMES = ['light', 'gray', 'dark'];
  const THEME_LABELS = { light: 'Light', gray: 'Gray', dark: 'Dark', sepia: 'Sepia', 'high-contrast': 'High contrast' };
  const DECK_BEHAVIORS = [
    { id: 'auto', label: 'Auto-hide' },
    { id: 'always', label: 'Always visible' },
    { id: 'compact', label: 'Compact icons' }
  ];
  const ACCENTS = [
    { id: 'forest', label: 'Forest', swatch: '#17583f' },
    { id: 'ocean', label: 'Ocean', swatch: '#155485' },
    { id: 'amber', label: 'Amber', swatch: '#8d4e06' },
    { id: 'plum', label: 'Plum', swatch: '#5b3f8c' },
    { id: 'rose', label: 'Rose', swatch: '#943248' }
  ];
  const FONTS = [
    { id: 'sans', label: 'Sans' },
    { id: 'serif', label: 'Serif' },
    { id: 'readable', label: 'Readable' },
    { id: 'mono', label: 'Mono' }
  ];
  const DENSITIES = [
    { id: 'compact', label: 'Compact' },
    { id: 'comfortable', label: 'Comfortable' },
    { id: 'spacious', label: 'Spacious' }
  ];
  const SPACINGS = [
    { id: 1.35, label: 'Tight' },
    { id: 1.5, label: 'Balanced' },
    { id: 1.65, label: 'Relaxed' }
  ];

  const DEFAULTS = Object.freeze({
    theme: 'light',
    themeSource: 'manual', // 'manual' | 'system'
    accent: 'forest',
    font: 'sans',
    fontSize: 14,
    lineHeight: 1.5,
    density: 'comfortable',
    motion: 'system', // 'system' | 'reduced'
    warm: 0,
    focus: false,
    autoSchedule: false,
    scheduleStart: '19:00',
    scheduleEnd: '07:00',
    eyeRest: false,
    deckBehavior: 'auto',
    updatedAt: 0
  });

  const ICONS = {
    palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a10 10 0 0 0 0 20c1.3 0 2-.8 2-2 0-.5-.2-1-.5-1.4-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.2A4.8 4.8 0 0 0 22 10.5C22 5.8 17.5 2 12 2z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="15.5" cy="8.5" r="1"/><circle cx="17" cy="13" r="1"/></svg>',
    light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    gray: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" opacity="0.35"/></svg>',
    dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>',
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>',
    warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17h.01"/></svg>',
    danger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
  };

  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
  const darkMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const motionMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function normalizeTheme(val) {
    if (val === 'forest') return 'light';
    if (val === 'midnight') return 'dark';
    return THEMES.includes(val) ? val : 'light';
  }

  function sanitize(raw) {
    const p = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
    p.theme = normalizeTheme(p.theme);
    p.themeSource = p.themeSource === 'system' ? 'system' : 'manual';
    p.accent = ACCENTS.some(a => a.id === p.accent) ? p.accent : DEFAULTS.accent;
    p.font = FONTS.some(f => f.id === p.font) ? p.font : DEFAULTS.font;
    p.fontSize = Math.min(18, Math.max(12, Number(p.fontSize) || DEFAULTS.fontSize));
    p.lineHeight = [1.35, 1.5, 1.65].includes(Number(p.lineHeight)) ? Number(p.lineHeight) : DEFAULTS.lineHeight;
    p.density = DENSITIES.some(d => d.id === p.density) ? p.density : DEFAULTS.density;
    p.motion = p.motion === 'reduced' ? 'reduced' : 'system';
    p.warm = Math.min(35, Math.max(0, Math.round(Number(p.warm) || 0)));
    p.focus = Boolean(p.focus);
    p.autoSchedule = Boolean(p.autoSchedule);
    p.scheduleStart = /^\d{2}:\d{2}$/.test(p.scheduleStart) ? p.scheduleStart : DEFAULTS.scheduleStart;
    p.scheduleEnd = /^\d{2}:\d{2}$/.test(p.scheduleEnd) ? p.scheduleEnd : DEFAULTS.scheduleEnd;
    p.eyeRest = Boolean(p.eyeRest);
    p.deckBehavior = DECK_BEHAVIORS.some(b => b.id === p.deckBehavior) ? p.deckBehavior : DEFAULTS.deckBehavior;
    p.updatedAt = Number(p.updatedAt) || 0;
    return p;
  }

  function loadLocal() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return sanitize(JSON.parse(saved));
      // Migrate legacy theme/font keys cleanly on first upgrade
      const legacyTheme = localStorage.getItem(LEGACY_THEME_KEY);
      const legacyFont = localStorage.getItem(LEGACY_FONT_KEY);
      if (legacyTheme || legacyFont) {
        return sanitize({
          theme: legacyTheme || DEFAULTS.theme,
          font: legacyFont || DEFAULTS.font
        });
      }
    } catch {
      /* storage unavailable */
    }
    // Respect OS dark preference on brand new sessions with no saved preference
    if (darkMedia?.matches) {
      return sanitize({ theme: 'dark', themeSource: 'system' });
    }
    return sanitize(DEFAULTS);
  }

  function toMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function isWithinSchedule(startStr, endStr, now = new Date()) {
    const cur = now.getHours() * 60 + now.getMinutes();
    const start = toMinutes(startStr);
    const end = toMinutes(endStr);
    if (start === end) return false;
    return start < end ? (cur >= start && cur < end) : (cur >= start || cur < end);
  }

  function resolveEffectiveTheme(prefs) {
    if (prefs.autoSchedule) {
      return isWithinSchedule(prefs.scheduleStart, prefs.scheduleEnd)
        ? 'dark'
        : (prefs.theme === 'dark' ? 'light' : prefs.theme);
    }
    if (prefs.themeSource === 'system') {
      return darkMedia?.matches ? 'dark' : 'light';
    }
    return prefs.theme;
  }

  function isMotionReduced(prefs) {
    return prefs.motion === 'reduced' || Boolean(motionMedia?.matches);
  }

  let current = loadLocal();
  let drawer = null;
  let lastTrigger = null;
  let eyeRestTimer = 0;
  let scheduleTimer = 0;
  let serverTimer = 0;

  function ensureChrome() {
    if (!document.body) return;
    if (!document.getElementById('sheetlessWarmOverlay')) {
      const overlay = document.createElement('div');
      overlay.id = 'sheetlessWarmOverlay';
      overlay.setAttribute('aria-hidden', 'true');
      document.body.append(overlay);
    }
    if (!document.getElementById('sheetlessToastRegion')) {
      const region = document.createElement('div');
      region.id = 'sheetlessToastRegion';
      region.className = 'toastRegion';
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'false');
      document.body.append(region);
    }
  }

  function syncIframe(effectiveTheme) {
    const frame = document.getElementById('excelFrame');
    if (!frame) return;
    try {
      const doc = frame.contentDocument;
      if (!doc?.documentElement) return;
      const root = doc.documentElement;
      root.dataset.theme = effectiveTheme;
      root.dataset.accent = current.accent;
      root.dataset.density = current.density;
      root.dataset.font = current.font;
      root.dataset.motion = isMotionReduced(current) ? 'reduced' : 'normal';
      root.dataset.focus = current.focus ? 'on' : 'off';
      root.style.setProperty('--font-size-base', current.fontSize + 'px');
      root.style.setProperty('--line-height', String(current.lineHeight));
      root.style.setProperty('--warm-strength', String((current.warm / 100).toFixed(2)));
    } catch {
      /* cross-origin or detached */
    }
  }

  function updateQuickToggles(effectiveTheme) {
    document.querySelectorAll('[data-theme-cycle]').forEach(btn => {
      const label = THEME_LABELS[effectiveTheme] || 'Light';
      const idx = CYCLE_THEMES.indexOf(effectiveTheme);
      const next = CYCLE_THEMES[(idx + 1) % CYCLE_THEMES.length];
      btn.setAttribute('aria-label', 'Theme: ' + label + '. Switch to ' + THEME_LABELS[next]);
      btn.title = 'Theme: ' + label + ' (click to switch to ' + THEME_LABELS[next] + ')';
      btn.innerHTML = (ICONS[effectiveTheme] || ICONS.light) + '<span class="themeCycleLabel">' + label + '</span>';
    });
  }

  function apply(prefs = current) {
    current = sanitize(prefs);
    const root = document.documentElement;
    const effective = resolveEffectiveTheme(current);
    const reduced = isMotionReduced(current);

    root.dataset.theme = effective;
    root.dataset.accent = current.accent;
    root.dataset.density = current.density;
    root.dataset.font = current.font;
    root.dataset.motion = reduced ? 'reduced' : 'normal';
    root.dataset.focus = current.focus ? 'on' : 'off';
    root.dataset.deckBehavior = current.deckBehavior;
    root.style.setProperty('--font-size-base', current.fontSize + 'px');
    root.style.setProperty('--line-height', String(current.lineHeight));
    root.style.setProperty('--warm-strength', String((current.warm / 100).toFixed(2)));

    // Keep meta theme-color in sync for browser/PWA chrome
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = effective === 'dark' ? '#141b19' : effective === 'gray' ? '#e4e8e5' : '#17583f';
    }

    ensureChrome();
    updateQuickToggles(effective);
    syncIframe(effective);
    syncDrawerUI();
    window.dispatchEvent(new CustomEvent('sheetless:appearance', { detail: { prefs: current, effectiveTheme: effective } }));
  }

  function saveLocal(prefs = current) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      localStorage.setItem(LEGACY_THEME_KEY, resolveEffectiveTheme(prefs) === 'dark' ? 'midnight' : 'forest');
      localStorage.setItem(LEGACY_FONT_KEY, prefs.font === 'serif' ? 'serif' : 'sans');
    } catch {
      /* private mode */
    }
  }

  function persistServer(prefs = current) {
    clearTimeout(serverTimer);
    serverTimer = setTimeout(async () => {
      if (typeof window.api !== 'function' || window.isLocalStaticMode?.()) return;
      try {
        await window.api('preferences', { preferences: prefs });
      } catch {
        /* non-fatal offline fallback; localStorage keeps preferences */
      }
    }, 350);
  }

  function update(patch, { animate = true, broadcast = true, persist = true } = {}) {
    const next = sanitize({ ...current, ...patch, updatedAt: Date.now() });
    apply(next, { animate });
    saveLocal(next);
    setupTimers();
    if (broadcast) bc?.postMessage({ type: 'prefs', prefs: next });
    if (persist) persistServer(next);
  }

  function cycleTheme() {
    const effective = resolveEffectiveTheme(current);
    const idx = CYCLE_THEMES.indexOf(effective);
    const next = CYCLE_THEMES[(idx + 1) % CYCLE_THEMES.length];
    update({ theme: next, themeSource: 'manual', autoSchedule: false }, { animate: true });
    toast(THEME_LABELS[next] + ' mode active', { tone: 'info', duration: 2200 });
  }

  function toast(message, opts = {}) {
    ensureChrome();
    const region = document.getElementById('sheetlessToastRegion');
    if (!region || !message) return;
    const tone = opts.tone || 'info';
    const item = document.createElement('div');
    item.className = 'toast';
    item.dataset.tone = tone;
    item.setAttribute('role', tone === 'danger' ? 'alert' : 'status');

    const icon = document.createElement('span');
    icon.className = 'toastIcon';
    icon.innerHTML = ICONS[opts.icon || tone] || ICONS.info;

    const body = document.createElement('div');
    body.className = 'toastBody';
    if (opts.title) {
      const strong = document.createElement('strong');
      strong.textContent = opts.title;
      body.append(strong);
    }
    const text = document.createElement('span');
    text.textContent = message;
    body.append(text);

    if (Array.isArray(opts.actions) && opts.actions.length) {
      const bar = document.createElement('div');
      bar.className = 'toastActions';
      for (const act of opts.actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = act.primary ? 'primary' : 'button';
        b.textContent = act.label;
        b.onclick = () => {
          act.onClick?.();
          item.remove();
        };
        bar.append(b);
      }
      body.append(bar);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toastClose';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';
    closeBtn.onclick = () => item.remove();

    item.append(icon, body, closeBtn);
    region.append(item);

    while (region.children.length > 4) region.firstElementChild?.remove();
    const ms = opts.duration ?? 4200;
    if (ms > 0) setTimeout(() => item.remove(), ms);
    return item;
  }

  function setupTimers() {
    clearInterval(eyeRestTimer);
    clearInterval(scheduleTimer);
    if (current.eyeRest) {
      eyeRestTimer = setInterval(() => {
        toast('Look at something 20 feet away for 20 seconds to relax your eyes.', {
          title: '20-20-20 eye rest',
          icon: 'eye',
          tone: 'info',
          duration: 22000,
          actions: [{ label: 'Dismiss', primary: true }]
        });
      }, 20 * 60 * 1000);
    }
    if (current.autoSchedule) {
      scheduleTimer = setInterval(() => apply(current, { animate: true }), 60 * 1000);
    }
  }

  function makeRadioGroup(labelText, items, getSelected, onSelect, renderItem) {
    const group = document.createElement('div');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', labelText);
    const buttons = items.map(item => {
      const btn = renderItem(item);
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.dataset.radioValue = String(item.id);
      btn.onclick = () => onSelect(item.id);
      btn.addEventListener('keydown', e => {
        const idx = buttons.indexOf(btn);
        let nextIdx = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % buttons.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + buttons.length) % buttons.length;
        if (nextIdx >= 0) {
          e.preventDefault();
          buttons[nextIdx].focus();
          buttons[nextIdx].click();
        }
      });
      group.append(btn);
      return btn;
    });
    group._sync = () => {
      const selected = String(getSelected());
      buttons.forEach(btn => {
        const active = btn.dataset.radioValue === selected;
        btn.setAttribute('aria-checked', String(active));
        btn.tabIndex = active ? 0 : -1;
      });
    };
    return group;
  }

  function makeSwitchRow(title, subtitle, getChecked, onToggle) {
    const row = document.createElement('div');
    row.className = 'settingRow';
    const text = document.createElement('div');
    text.className = 'settingRowText';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const id = 'sw-' + Math.random().toString(36).slice(2, 8);
    strong.id = id;
    const small = document.createElement('small');
    small.textContent = subtitle;
    text.append(strong, small);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'switchBtn';
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-labelledby', id);
    btn.onclick = () => onToggle(!getChecked());
    row.append(text, btn);
    row._sync = () => btn.setAttribute('aria-checked', String(Boolean(getChecked())));
    return row;
  }

  const syncers = [];

  function buildDrawer() {
    if (drawer) return drawer;
    drawer = document.createElement('dialog');
    drawer.className = 'appearanceDrawer';
    drawer.id = 'appearanceDrawer';
    drawer.setAttribute('aria-labelledby', 'appearanceDrawerTitle');

    const head = document.createElement('div');
    head.className = 'appearanceHead';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'appearanceTitleWrap';
    const iconSpan = document.createElement('span');
    iconSpan.innerHTML = ICONS.palette;
    const titleText = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.id = 'appearanceDrawerTitle';
    h2.textContent = 'Appearance & comfort';
    const sub = document.createElement('p');
    sub.textContent = 'Live preview across workspace, BI, and workbooks';
    titleText.append(h2, sub);
    titleWrap.append(iconSpan, titleText);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close';
    closeBtn.setAttribute('aria-label', 'Close appearance settings');
    closeBtn.textContent = '×';
    closeBtn.onclick = () => drawer.close();
    head.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'appearanceBody';

    const section = title => {
      const s = document.createElement('section');
      s.className = 'appearanceSection';
      const h = document.createElement('h3');
      h.textContent = title;
      s.append(h);
      body.append(s);
      return s;
    };

    // 1. Theme mode + Auto schedule
    const themeSec = section('Theme mode');
    const themeGroup = makeRadioGroup(
      'Theme mode',
      THEMES.map(id => ({ id, label: THEME_LABELS[id] })),
      () => resolveEffectiveTheme(current),
      id => update({ theme: id, themeSource: 'manual', autoSchedule: false }),
      item => {
        const card = document.createElement('button');
        card.className = 'themeCard';
        card.innerHTML =
          '<div class="themePreview" data-mode="' + item.id + '" aria-hidden="true">' +
            '<div class="themePreviewBar"><span class="themePreviewDot"></span></div>' +
            '<div class="themePreviewGrid"><div class="themePreviewLines"><span></span><span></span><span></span></div><div class="themePreviewBtn"></div></div>' +
          '</div>' +
          '<span class="themeCardLabel"><span>' + item.label + '</span></span>';
        return card;
      }
    );
    themeGroup.className = 'appearanceCards';
    syncers.push(themeGroup);
    themeSec.append(themeGroup);

    const sysRow = makeSwitchRow(
      'Follow system appearance',
      'Automatically match your OS light or dark mode.',
      () => current.themeSource === 'system' && !current.autoSchedule,
      on => update({ themeSource: on ? 'system' : 'manual', autoSchedule: false })
    );
    syncers.push(sysRow);
    themeSec.append(sysRow);

    const schedRow = makeSwitchRow(
      'Auto schedule Dark mode',
      'Switch to Dark during evening hours.',
      () => current.autoSchedule,
      on => update({ autoSchedule: on })
    );
    syncers.push(schedRow);
    const schedGrid = document.createElement('div');
    schedGrid.className = 'scheduleGrid';
    const startLbl = document.createElement('label');
    startLbl.textContent = 'Dark starts';
    const startInp = document.createElement('input');
    startInp.type = 'time';
    startInp.onchange = () => update({ scheduleStart: startInp.value || '19:00' });
    startLbl.append(startInp);

    const endLbl = document.createElement('label');
    endLbl.textContent = 'Light resumes';
    const endInp = document.createElement('input');
    endInp.type = 'time';
    endInp.onchange = () => update({ scheduleEnd: endInp.value || '07:00' });
    endLbl.append(endInp);

    schedGrid.append(startLbl, endLbl);
    syncers.push({
      _sync: () => {
        schedGrid.hidden = !current.autoSchedule;
        startInp.value = current.scheduleStart;
        endInp.value = current.scheduleEnd;
      }
    });
    themeSec.append(schedRow, schedGrid);

    // 2. Accent color
    const accentSec = section('Accent color');
    const accentGroup = makeRadioGroup(
      'Accent color',
      ACCENTS,
      () => current.accent,
      id => update({ accent: id }),
      item => {
        const btn = document.createElement('button');
        btn.className = 'swatchBtn';
        btn.innerHTML = '<span class="swatchDot" style="background:' + item.swatch + '" aria-hidden="true"></span><span>' + item.label + '</span>';
        return btn;
      }
    );
    accentGroup.className = 'swatchGrid';
    syncers.push(accentGroup, {
      _sync: () => {
        accentGroup.querySelectorAll('.swatchBtn').forEach(b => {
          b.querySelector('.swatchDot').textContent = b.dataset.radioValue === current.accent ? '✓' : '';
        });
      }
    });
    accentSec.append(accentGroup);

    // 3. Text & Density
    const textSec = section('Text & density');
    const fontGroup = makeRadioGroup(
      'Font family',
      FONTS,
      () => current.font,
      id => update({ font: id }),
      item => {
        const b = document.createElement('button');
        b.className = 'optionPill';
        b.textContent = item.label;
        return b;
      }
    );
    fontGroup.className = 'optionRow';
    syncers.push(fontGroup);

    const sizeWrap = document.createElement('div');
    sizeWrap.className = 'sliderWrap';
    const sizeHead = document.createElement('div');
    sizeHead.className = 'sliderHead';
    const sizeLbl = document.createElement('label');
    sizeLbl.htmlFor = 'appFontSize';
    sizeLbl.style.margin = '0';
    sizeLbl.textContent = 'Base text size';
    const sizeOut = document.createElement('output');
    sizeHead.append(sizeLbl, sizeOut);
    const sizeRange = document.createElement('input');
    sizeRange.id = 'appFontSize';
    sizeRange.type = 'range';
    sizeRange.min = '12';
    sizeRange.max = '18';
    sizeRange.step = '1';
    sizeRange.oninput = () => update({ fontSize: Number(sizeRange.value) }, { animate: false });
    sizeWrap.append(sizeHead, sizeRange);
    syncers.push({
      _sync: () => {
        sizeRange.value = String(current.fontSize);
        sizeOut.textContent = current.fontSize + 'px';
      }
    });

    const spacingGroup = makeRadioGroup(
      'Line spacing',
      SPACINGS,
      () => current.lineHeight,
      id => update({ lineHeight: Number(id) }),
      item => {
        const b = document.createElement('button');
        b.className = 'optionPill';
        b.textContent = item.label;
        return b;
      }
    );
    spacingGroup.className = 'optionRow';
    syncers.push(spacingGroup);

    const densityGroup = makeRadioGroup(
      'Interface density',
      DENSITIES,
      () => current.density,
      id => update({ density: id }),
      item => {
        const b = document.createElement('button');
        b.className = 'optionPill';
        b.textContent = item.label;
        return b;
      }
    );
    densityGroup.className = 'optionRow';
    syncers.push(densityGroup);

    textSec.append(fontGroup, sizeWrap, spacingGroup, densityGroup);

    // 4. Motion
    const motionSec = section('Motion');
    const motionRow = makeSwitchRow(
      'Reduce animations',
      'Disable theme transitions, shimmer, and motion.',
      () => current.motion === 'reduced',
      on => update({ motion: on ? 'reduced' : 'system' }, { animate: false })
    );
    syncers.push(motionRow);
    motionSec.append(motionRow);

    // 4b. Deck behavior
    const deckSec = section('Deck navigation');
    const deckGroup = makeRadioGroup(
      'Deck behavior',
      DECK_BEHAVIORS,
      () => current.deckBehavior,
      id => update({ deckBehavior: id }),
      item => {
        const b = document.createElement('button');
        b.className = 'optionPill';
        b.textContent = item.label;
        return b;
      }
    );
    deckGroup.className = 'optionRow';
    syncers.push(deckGroup);
    deckSec.append(deckGroup);

    // 5. Eye comfort
    const eyeSec = section('Eye comfort');
    const warmWrap = document.createElement('div');
    warmWrap.className = 'sliderWrap';
    const warmHead = document.createElement('div');
    warmHead.className = 'sliderHead';
    const warmLbl = document.createElement('label');
    warmLbl.htmlFor = 'appWarmSlider';
    warmLbl.style.margin = '0';
    warmLbl.textContent = 'Warm filter strength';
    const warmOut = document.createElement('output');
    warmHead.append(warmLbl, warmOut);
    const warmRange = document.createElement('input');
    warmRange.id = 'appWarmSlider';
    warmRange.type = 'range';
    warmRange.min = '0';
    warmRange.max = '35';
    warmRange.step = '1';
    warmRange.oninput = () => update({ warm: Number(warmRange.value) }, { animate: false });
    warmWrap.append(warmHead, warmRange);
    syncers.push({
      _sync: () => {
        warmRange.value = String(current.warm);
        warmOut.textContent = current.warm === 0 ? 'Off' : current.warm + '%';
      }
    });

    const focusRow = makeSwitchRow(
      'Focus mode',
      'Softly dim non-essential chrome and secondary badges.',
      () => current.focus,
      on => update({ focus: on })
    );
    syncers.push(focusRow);

    const restRow = makeSwitchRow(
      '20-20-20 eye-rest reminder',
      'Optional gentle notice every 20 minutes (off by default).',
      () => current.eyeRest,
      on => {
        update({ eyeRest: on });
        if (on) toast('Eye-rest reminders enabled (every 20 minutes).', { icon: 'eye', tone: 'info' });
      }
    );
    syncers.push(restRow);

    eyeSec.append(warmWrap, focusRow, restRow);

    // Footer
    const foot = document.createElement('div');
    foot.className = 'appearanceFoot';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btnSecondary';
    resetBtn.textContent = 'Reset to defaults';
    resetBtn.onclick = () => {
      update({ ...DEFAULTS }, { animate: true });
      toast('Appearance reset to defaults.', { tone: 'success', duration: 2400 });
    };

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btnPrimary';
    doneBtn.textContent = 'Done';
    doneBtn.onclick = () => drawer.close();
    foot.append(resetBtn, doneBtn);

    drawer.append(head, body, foot);
    drawer.addEventListener('click', e => {
      if (e.target === drawer) drawer.close();
    });
    drawer.addEventListener('close', () => {
      window.SheetlessDeck?.unlock('appearance-drawer');
      if (lastTrigger && typeof lastTrigger.focus === 'function') lastTrigger.focus();
    });
    document.body.append(drawer);
    syncDrawerUI();
    return drawer;
  }

  function syncDrawerUI() {
    for (const s of syncers) s._sync?.();
  }

  function openDrawer(trigger = document.activeElement) {
    lastTrigger = trigger;
    const d = buildDrawer();
    syncDrawerUI();
    window.SheetlessDeck?.lock('appearance-drawer', { kind: 'ui' });
    if (!d.open) d.showModal();
  }

  async function syncFromServer() {
    if (typeof window.api !== 'function' || window.isLocalStaticMode?.()) return;
    try {
      const res = await window.api('preferences');
      if (res?.preferences && typeof res.preferences === 'object') {
        const remote = sanitize(res.preferences);
        if (remote.updatedAt > current.updatedAt) {
          apply(remote, { animate: false });
          saveLocal(remote);
        }
      }
    } catch {
      /* ignore when unauthenticated or unavailable */
    }
  }

  // Bind triggers across workspace, BI, and secondary pages
  function bindTriggers() {
    document.querySelectorAll('[data-appearance-open], #appearance').forEach(btn => {
      btn.onclick = () => openDrawer(btn);
    });
    document.querySelectorAll('[data-theme-cycle]').forEach(btn => {
      btn.onclick = () => cycleTheme();
    });
  }

  // Cross-tab & OS preference listeners
  window.addEventListener('storage', e => {
    if (e.key === STORAGE_KEY && e.newValue) {
      try {
        apply(JSON.parse(e.newValue), { animate: true });
        setupTimers();
      } catch { /* ignore */ }
    }
  });
  bc?.addEventListener('message', e => {
    if (e.data?.type === 'prefs' && e.data.prefs) {
      apply(e.data.prefs, { animate: true });
      setupTimers();
    }
  });
  darkMedia?.addEventListener?.('change', () => {
    if (current.themeSource === 'system') apply(current, { animate: true });
  });
  motionMedia?.addEventListener?.('change', () => apply(current, { animate: false }));

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      apply(current, { animate: false });
      bindTriggers();
      setupTimers();
    });
  } else {
    apply(current, { animate: false });
    bindTriggers();
    setupTimers();
  }

  window.SheetlessAppearance = {
    DEFAULTS,
    ICONS,
    get: () => ({ ...current }),
    getEffectiveTheme: () => resolveEffectiveTheme(current),
    apply,
    update,
    cycleTheme,
    openDrawer,
    toast,
    bindTriggers,
    syncFromServer
  };
})();
