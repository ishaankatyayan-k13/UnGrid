try {
  const p = JSON.parse(localStorage.getItem('sheetless-appearance-v1') || '{}');
  const theme = ['light','gray','dark','sepia','high-contrast'].includes(p.theme) ? p.theme :
    matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  if (['forest','ocean','amber','plum','rose'].includes(p.accent)) document.documentElement.dataset.accent = p.accent;
} catch {}
