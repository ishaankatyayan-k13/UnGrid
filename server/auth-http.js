import { createAuthCore } from './auth-core.mjs';
import { getStore } from './store';

let core;
export function authCore() {
  return core ??= createAuthCore({ db: getStore().db });
}

export function configuredOrigin() {
  try {
    const value = process.env.SHEETLESS_PUBLIC_ORIGIN;
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value ? value : null;
  } catch { return null; }
}

export function activeAccount(cookie) {
  if (!cookie?.includes('sheetless_auth=') || !configuredOrigin() || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET || process.env.VERCEL) return null;
  return authCore().authenticate(cookie);
}

export function loginPath(path) {
  return '/login?returnTo=' + encodeURIComponent(path);
}

// Only known app documents are valid destinations after the Google round trip.
export function safeDestination(value) {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') ||
      value.startsWith('//') || /[\\\x00-\x1f]/.test(value)) return '/';
  const url = new URL(value, 'https://ungrid.invalid');
  if (url.origin !== 'https://ungrid.invalid' ||
      !['/', '/excel.html', '/business.html', '/index.html'].includes(url.pathname)) return '/';
  return url.pathname + url.search + url.hash;
}

export function checkTransport(req) {
  const origin = configuredOrigin();
  const secure = req.socket.encrypted || (process.env.SHEETLESS_TRUST_PROXY === '1' &&
    req.headers['x-forwarded-proto'] === 'https');
  return origin && new URL(origin).host === req.headers.host && secure;
}

export function requireAccount(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!checkTransport(req)) {
    res.status(403).json({ error: 'Open the configured HTTPS workspace to continue.' });
    return null;
  }
  if (!['GET','HEAD'].includes(req.method) && req.headers.origin !== configuredOrigin()) {
    res.status(403).json({ error: 'Use this workspace to make changes.' });
    return null;
  }
  const account = activeAccount(req.headers.cookie);
  if (!account) res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
  return account;
}
