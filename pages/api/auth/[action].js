import { authCore, configuredOrigin, checkTransport, requireAccount, safeDestination } from '../../../server/auth-http';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const { action } = req.query;
  const methods = { start: 'POST', callback: 'GET', status: 'GET', logout: 'POST' };
  if (!Object.hasOwn(methods, action)) return res.status(404).end();
  if (req.method !== methods[action]) {
    res.setHeader('Allow', methods[action]);
    return res.status(405).end();
  }
  if (!configuredOrigin()) return res.redirect(303, '/login?error=setup');
  if (!checkTransport(req) || (req.method === 'POST' && req.headers.origin !== configuredOrigin())) {
    return res.status(403).json({ error: 'Use the configured HTTPS workspace.' });
  }
  const cookieHeader = req.headers.cookie || '';
  const ip = req.socket.remoteAddress || 'unknown';
  try {
    const auth = authCore();
    if (action === 'start') {
      const flow = await auth.start({ ip, returnTo: safeDestination(req.body?.returnTo) });
      res.setHeader('Set-Cookie', flow.stateCookie);
      return res.redirect(303, flow.url);
    }
    if (action === 'callback') {
      const login = await auth.callback({ code: req.query.code, state: req.query.state, cookieHeader, ip });
      res.setHeader('Set-Cookie', [login.cookie, login.clearStateCookie]);
      return res.redirect(303, safeDestination(login.returnTo));
    }
    if (!requireAccount(req, res)) return;
    if (action === 'logout') {
      res.setHeader('Set-Cookie', auth.logout(cookieHeader).cookie);
      return res.status(204).end();
    }
    const current = auth.authenticate(cookieHeader, { rotate: true });
    if (!current) return res.status(401).json({ error: 'Sign in again.' });
    if (current.cookie) res.setHeader('Set-Cookie', current.cookie);
    return res.json({ user: current.user });
  } catch (error) {
    if (action === 'callback' || action === 'start') {
      if (action === 'callback') {
        try { res.setHeader('Set-Cookie', authCore().clearStateCookie()); } catch {}
      }
      const reason = error.status === 429 ? 'busy' : action === 'callback' ? 'signin' : 'setup';
      return res.redirect(303, '/login?error=' + reason);
    }
    return res.status(503).json({ error: 'Account service unavailable. Please retry.' });
  }
}
