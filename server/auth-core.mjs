import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const MINUTE = 60_000;
const opaque = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export class AuthError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}
function fail(code, message, status) { throw new AuthError(code, message, status); }
function cookieValue(header, name) {
  if (typeof header !== 'string' || header.length > 16384) return '';
  const entries = header.split(';').map(v => v.trim()).filter(v => v.startsWith(name + '='));
  return entries.length === 1 ? entries[0].slice(name.length + 1) : '';
}
function safeReturn(value) {
  return typeof value === 'string' && value.length <= 2048 && /^\/(?!\/)/.test(value)
    && !/[\\\x00-\x20\x7f]/.test(value) ? value : '/';
}
function publicUser(row) { return { id: row.id, email: row.email, name: row.name, givenName: row.given_name, picture: row.picture, accountType: row.account_type }; }

// db must be a persistent node:sqlite DatabaseSync shared with the workspace store.
export function createAuthCore({ db, env = process.env, fetchImpl = fetch, clock = Date.now, jwtKey } = {}) {
  let origin;
  try { origin = new URL(env.SHEETLESS_PUBLIC_ORIGIN); } catch { fail('auth_config', 'Set SHEETLESS_PUBLIC_ORIGIN before enabling sign in.', 503); }
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash)
    fail('auth_config', 'Sign in requires an HTTPS public origin.', 503);
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) fail('auth_config', 'Google sign in is not configured.', 503);
  if (!db) fail('auth_config', 'Persistent account storage is required.', 503);
  db.exec(readFileSync(new URL('./migrations/001-auth.sql', import.meta.url), 'utf8'));
  const cookie = (name, value, seconds) => `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${seconds}; Secure`;
  const clearStateCookie = () => cookie('sheetless_oauth', '', 0);
  const callbackUrl = origin.origin + '/api/auth/callback';
  let discoveryPromise, remoteKey;
  async function discovery() {
    if (!discoveryPromise) discoveryPromise = (async () => {
      const response = await fetchImpl('https://accounts.google.com/.well-known/openid-configuration', { signal: AbortSignal.timeout(10000) });
      if (!response.ok) fail('provider_unavailable', 'Google sign in is temporarily unavailable.', 502);
      const info = await response.json();
      if (info.issuer !== 'https://accounts.google.com'
          || info.authorization_endpoint !== 'https://accounts.google.com/o/oauth2/v2/auth'
          || info.token_endpoint !== 'https://oauth2.googleapis.com/token'
          || info.jwks_uri !== 'https://www.googleapis.com/oauth2/v3/certs')
        fail('provider_unavailable', 'Google sign in configuration could not be verified.', 502);
      return info;
    })().catch(error => { discoveryPromise = undefined; throw error; });
    return discoveryPromise;
  }
  function rateLimit(action, ip, max) {
    const now = clock(), key = hash(action + ':' + String(ip).slice(0, 256));
    db.prepare('DELETE FROM auth_rate_limits WHERE expires_at <= ?').run(now);
    const row = db.prepare(`INSERT INTO auth_rate_limits VALUES (?,1,?) ON CONFLICT(key_hash)
      DO UPDATE SET count=count+1 RETURNING count`).get(key, now + 10 * MINUTE);
    if (row.count > max) fail('rate_limit', 'Too many sign in attempts. Try again later.', 429);
  }
  function cleanup() {
    const now = clock();
    db.prepare('DELETE FROM auth_oauth WHERE expires_at <= ?').run(now);
    db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ? OR absolute_expires_at <= ?').run(now, now);
  }
  async function start({ ip = 'unknown', returnTo = '/' } = {}) {
    rateLimit('start', ip, 20); cleanup();
    const info = await discovery(), state = opaque(), browser = opaque(), nonce = opaque(), verifier = opaque();
    db.prepare('INSERT INTO auth_oauth VALUES (?,?,?,?,?,?)')
      .run(hash(state), hash(browser), hash(nonce), verifier, safeReturn(returnTo), clock() + 10 * MINUTE);
    const url = new URL(info.authorization_endpoint);
    for (const [key, value] of Object.entries({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: callbackUrl,
      response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256', prompt: 'select_account' })) url.searchParams.set(key, value);
    return { url: url.href, stateCookie: cookie('sheetless_oauth', browser, 600) };
  }
  async function callback({ code, state, cookieHeader, ip = 'unknown' } = {}) {
    rateLimit('callback', ip, 40); cleanup();
    const browser = cookieValue(cookieHeader, 'sheetless_oauth');
    if (!tokenPattern.test(state || '') || !tokenPattern.test(browser) || typeof code !== 'string' || !code || code.length > 4096)
      fail('invalid_state', 'This sign in attempt expired. Start sign in again.');
    // DELETE RETURNING consumes the browser-bound transaction before any async work.
    const txn = db.prepare('DELETE FROM auth_oauth WHERE state_hash=? AND browser_hash=? AND expires_at>? RETURNING *')
      .get(hash(state), hash(browser), clock());
    if (!txn) fail('invalid_state', 'This sign in attempt expired. Start sign in again.');
    const info = await discovery();
    let claims;
    try {
      const response = await fetchImpl(info.token_endpoint, { method: 'POST', signal: AbortSignal.timeout(10000),
        headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({
          code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: callbackUrl, grant_type: 'authorization_code', code_verifier: txn.verifier }) });
      if (!response.ok) throw new Error('token exchange failed');
      const tokens = await response.json();
      remoteKey ??= jwtKey || createRemoteJWKSet(new URL(info.jwks_uri), { timeoutDuration: 10000 });
      ({ payload: claims } = await jwtVerify(tokens.id_token, remoteKey, { algorithms: ['RS256'],
        issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: env.GOOGLE_CLIENT_ID,
        currentDate: new Date(clock()), requiredClaims: ['sub', 'iat', 'exp', 'nonce', 'email', 'email_verified'], clockTolerance: 5 }));
      if (typeof claims.nonce !== 'string' || hash(claims.nonce) !== txn.nonce_hash
          || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255
          || claims.email_verified !== true || typeof claims.email !== 'string' || claims.email.length > 320
          || (claims.azp !== undefined && claims.azp !== env.GOOGLE_CLIENT_ID)
          || (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== env.GOOGLE_CLIENT_ID)
          || claims.iat > Math.floor(clock() / 1000) + 5) throw new Error('invalid claims');
    } catch { fail('invalid_identity', 'Google sign in could not be verified. Start sign in again.', 401); }
    const now = clock(), id = randomUUID();
    const user = db.prepare(`INSERT INTO auth_users VALUES (?,?,?,?,?,?,NULL,?,?,?) ON CONFLICT(google_sub)
      DO UPDATE SET email=excluded.email,name=excluded.name,given_name=excluded.given_name,picture=excluded.picture,
      updated_at=excluded.updated_at,last_login_at=excluded.last_login_at RETURNING *`)
      .get(id, claims.sub, claims.email, typeof claims.name === 'string' ? claims.name.slice(0, 200) : claims.email,
        typeof claims.given_name === 'string' ? claims.given_name.slice(0, 100) : '',
        typeof claims.picture === 'string' && /^https:\/\//.test(claims.picture) ? claims.picture.slice(0, 2048) : '', now, now, now);
    const token = opaque();
    db.prepare('INSERT INTO auth_sessions VALUES (?,?,?,?,?,?,?,?,?)')
      .run(randomUUID(), user.id, hash(token), null, null, now, now, now + 30 * MINUTE, now + 12 * 60 * MINUTE);
    db.prepare('INSERT INTO auth_audit VALUES (?,?,?,?)').run(randomUUID(), user.id, 'login', now);
    return { user: publicUser(user), cookie: cookie('sheetless_auth', token, 1800), clearStateCookie: clearStateCookie(), returnTo: txn.return_to };
  }
  function authenticate(cookieHeader, { rotate = false } = {}) {
    const token = cookieValue(cookieHeader, 'sheetless_auth');
    if (!tokenPattern.test(token)) return null;
    const tokenHash = hash(token), now = clock();
    const row = db.prepare(`SELECT s.*,u.email,u.name,u.given_name,u.picture,u.account_type FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id
      WHERE (s.token_hash=? OR (s.previous_hash=? AND s.previous_until>?)) AND s.expires_at>? AND s.absolute_expires_at>?`)
      .get(tokenHash, tokenHash, now, now, now);
    if (!row) return null;
    const result = { user: publicUser({ ...row, id: row.user_id }) };
    if (rotate && row.token_hash === tokenHash && now - row.rotated_at >= 15 * MINUTE) {
      const next = opaque(), expires = Math.min(now + 30 * MINUTE, row.absolute_expires_at);
      const updated = db.prepare(`UPDATE auth_sessions SET previous_hash=token_hash,previous_until=?,token_hash=?,rotated_at=?,expires_at=?
        WHERE id=? AND token_hash=?`).run(now + 30_000, hash(next), now, expires, row.id, tokenHash);
      if (updated.changes) result.cookie = cookie('sheetless_auth', next, Math.floor((expires - now) / 1000));
    }
    return result;
  }
  function logout(cookieHeader) {
    const token = cookieValue(cookieHeader, 'sheetless_auth');
    if (tokenPattern.test(token)) {
      const row = db.prepare('DELETE FROM auth_sessions WHERE token_hash=? OR previous_hash=? RETURNING user_id').get(hash(token), hash(token));
      if (row) db.prepare('INSERT INTO auth_audit VALUES (?,?,?,?)').run(randomUUID(), row.user_id, 'logout', clock());
    }
    return { cookie: cookie('sheetless_auth', '', 0) };
  }
  return { start, callback, authenticate, logout, clearStateCookie };
}
