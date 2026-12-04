(() => {
  const button = document.getElementById('installApp');
  let invitation;
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    invitation = event;
    button.hidden = false;
  });
  button.onclick = async () => {
    const event = invitation;
    invitation = null;
    button.hidden = true;
    if (event) await event.prompt();
  };
  addEventListener('appinstalled', () => { invitation = null; button.hidden = true; });
  if (window.isSecureContext && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
