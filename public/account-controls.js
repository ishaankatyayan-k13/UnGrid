(() => {
  const key = 'ungrid-account-logout';
  const signIn = () => {
    const url = '/login?returnTo=' + encodeURIComponent(location.pathname + location.search + location.hash);
    window.top.location.replace(url);
  };
  addEventListener('storage', e => { if (e.key === key) signIn(); });
  const channel = globalThis.BroadcastChannel && new BroadcastChannel(key);
  if (channel) channel.onmessage = signIn;
  let initialIdentity;
  async function check() {
    if (document.hidden) return;
    try {
      const res = await fetch('/api/auth/status', {cache:'no-store'});
      if (res.status === 401) return signIn();
      if (!res.ok) return;
      const {user} = await res.json();
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(user.id));
      const scope = Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2,'0')).join('');
      if (scope !== document.documentElement.dataset.account || (initialIdentity && initialIdentity !== user.id)) signIn();
      initialIdentity = user.id;
    } catch { /* Transient network errors keep the open workbook on screen. */ }
  }
  addEventListener('focus', check);
  addEventListener('pageshow', check);
  setInterval(check, 60000);
  const actions = document.querySelector('.topActions, .headerTools, #tools');
  if (!actions || window !== window.top || document.documentElement.dataset.deckReady === 'true') return;
  const logout = document.createElement('button');
  logout.type = 'button';
  logout.textContent = 'Sign out';
  logout.setAttribute('aria-label','Sign out of UnGrid');
  logout.onclick = async () => {
    logout.disabled = true;
    try {
      const result = await fetch('/api/auth/logout', {method:'POST', cache:'no-store'});
      if (!result.ok && result.status !== 401) throw Error();
      channel?.postMessage('signed-out');
      try { localStorage.setItem(key, String(Date.now())); } catch {}
      signIn();
    } catch { logout.disabled = false; logout.textContent = 'Retry sign out'; }
  };
  actions.append(logout);
})();
