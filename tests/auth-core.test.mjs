import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPair, SignJWT } from 'jose';
import { createAuthCore } from '../server/auth-core.mjs';

const env = { SHEETLESS_PUBLIC_ORIGIN: 'https://sheetless.test', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' };
const keys = await generateKeyPair('RS256');
const wrongKeys = await generateKeyPair('RS256');
async function fixture(overrides = {}) {
  const db = new DatabaseSync(':memory:');
  let now = Date.now(), nonce, challenge, exchange;
  let tokenClaims = {}, signingKey = keys.privateKey;
  const core = createAuthCore({ db, env, clock: () => now, jwtKey: keys.publicKey, fetchImpl: async (url, options) => {
    if (url.includes('well-known')) return Response.json({ issuer: 'https://accounts.google.com', authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth', token_endpoint: 'https://oauth2.googleapis.com/token', jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs' });
    exchange = options.body;
    const token = await new SignJWT({ nonce, email: 'person@example.com', email_verified: true, name: 'Person Example', given_name: 'Person', ...tokenClaims })
      .setProtectedHeader({ alg: 'RS256' }).setIssuer('https://accounts.google.com').setSubject('google-subject')
      .setAudience('test-client').setIssuedAt(Math.floor(now / 1000)).setExpirationTime(Math.floor(now / 1000) + 3600)
      .sign(signingKey);
    // Overrides applied above are intentionally followed by standard fields; custom JWT below covers registered fields.
    const actual = overrides.sign ? await overrides.sign({ nonce, now, keys }) : token;
    return Response.json({ id_token: actual });
  } });
  async function begin(returnTo = '/') {
    const started = await core.start({ ip: 'one', returnTo });
    const url = new URL(started.url); nonce = url.searchParams.get('nonce'); challenge = url.searchParams.get('code_challenge');
    return { code: 'code', state: url.searchParams.get('state'), cookieHeader: started.stateCookie.split(';')[0], ip: 'one' };
  }
  return { db, core, begin, advance: ms => { now += ms; }, claims: value => { tokenClaims = value; }, wrongKey: () => { signingKey = wrongKeys.privateKey; }, getExchange: () => exchange, getChallenge: () => challenge };
}
test('browser-bound one-time PKCE sign in, safe redirect and stable subject identity', async () => {
  const f = await fixture(), attempt = await f.begin('//evil.test');
  await assert.rejects(f.core.callback({ ...attempt, cookieHeader: 'sheetless_oauth=' + 'x'.repeat(43) }), { code: 'invalid_state' });
  const signed = await f.core.callback(attempt);
  assert.equal(signed.returnTo, '/'); assert.equal(signed.user.givenName, 'Person'); assert.equal(signed.user.accountType, null);
  assert.match(signed.cookie, /HttpOnly; SameSite=Lax; Path=.*Secure/);
  assert.match(signed.clearStateCookie, /Max-Age=0/);
  const { createHash } = await import('node:crypto');
  assert.equal(createHash('sha256').update(f.getExchange().get('code_verifier')).digest('base64url'), f.getChallenge());
  const row = f.db.prepare('SELECT * FROM auth_sessions').get();
  assert.notEqual(row.token_hash, signed.cookie.split('=')[1].split(';')[0]);
  await assert.rejects(f.core.callback(attempt), { code: 'invalid_state' });
  const again = await f.core.callback(await f.begin('/workspace?tab=one'));
  assert.equal(again.user.id, signed.user.id); assert.equal(again.returnTo, '/workspace?tab=one');
  f.db.close();
});
test('state expires and starts are rate limited persistently', async () => {
  const f = await fixture(), attempt = await f.begin(); f.advance(600001);
  await assert.rejects(f.core.callback(attempt), { code: 'invalid_state' });
  for (let i = 0; i < 20; i++) await f.begin();
  await assert.rejects(f.begin(), { code: 'rate_limit', status: 429 }); f.db.close();
});
test('rotation tolerates parallel old requests, expires grace, and logout revokes family', async () => {
  const f = await fixture(), signed = await f.core.callback(await f.begin()), old = signed.cookie.split(';')[0];
  f.advance(16 * 60000);
  const rotated = f.core.authenticate(old, { rotate: true }); assert.ok(rotated.cookie);
  assert.equal(f.core.authenticate(old, { rotate: true }).cookie, undefined);
  const current = rotated.cookie.split(';')[0];
  assert.ok(f.core.authenticate(current)); f.advance(30001); assert.equal(f.core.authenticate(old), null);
  f.core.logout(old); assert.equal(f.core.authenticate(current), null);
  assert.deepEqual(f.db.prepare('SELECT action FROM auth_audit ORDER BY created_at').all().map(v => v.action), ['login', 'logout']); f.db.close();
});
test('session idle and absolute TTL expire', async () => {
  const f = await fixture(), signed = await f.core.callback(await f.begin());
  f.advance(30 * 60000 + 1); assert.equal(f.core.authenticate(signed.cookie.split(';')[0]), null); f.db.close();
});
test('absolute TTL bounds an actively rotating session', async () => {
  const f = await fixture(), signed = await f.core.callback(await f.begin());
  let header = signed.cookie.split(';')[0];
  for (let i = 0; i < 44; i++) {
    f.advance(16 * 60000);
    const active = f.core.authenticate(header, { rotate: true }); assert.ok(active?.cookie); header = active.cookie.split(';')[0];
  }
  f.advance(16 * 60000 + 1); assert.equal(f.core.authenticate(header, { rotate: true }), null); f.db.close();
});
test('Google subject owns identity even when emails match', async () => {
  const f = await fixture({ sign: async ({ nonce, now, keys }) => new SignJWT({ sub: nonce, iss: 'https://accounts.google.com', aud: 'test-client', nonce, email: 'shared@example.com', email_verified: true, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 100 }).setProtectedHeader({ alg: 'RS256' }).sign(keys.privateKey) });
  const first = await f.core.callback(await f.begin()), second = await f.core.callback(await f.begin());
  assert.notEqual(first.user.id, second.user.id); assert.equal(first.user.email, second.user.email); f.db.close();
});
for (const [name, claims] of Object.entries({ nonce: { nonce: 'bad' }, email: { email_verified: false }, authorizedParty: { azp: 'attacker' } })) {
  test('rejects signed JWT with invalid ' + name, async () => {
    const f = await fixture(); f.claims(claims); await assert.rejects(f.core.callback(await f.begin()), { code: 'invalid_identity' }); f.db.close();
  });
}
for (const [name, mutation] of Object.entries({ issuer: { iss: 'https://attacker.test' }, audience: { aud: 'attacker' }, expired: { exp: 1 } })) {
  test('rejects cryptographically signed JWT with wrong ' + name, async () => {
    const f = await fixture({ sign: async ({ nonce, now, keys }) => new SignJWT({ sub: 'subject', iss: 'https://accounts.google.com', aud: 'test-client', nonce, email: 'person@example.com', email_verified: true, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 100, ...mutation }).setProtectedHeader({ alg: 'RS256' }).sign(keys.privateKey) });
    await assert.rejects(f.core.callback(await f.begin()), { code: 'invalid_identity' }); f.db.close();
  });
}
test('rejects wrong signing key and never creates a user', async () => {
  const f = await fixture(); f.wrongKey(); await assert.rejects(f.core.callback(await f.begin()), { code: 'invalid_identity' });
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM auth_users').get().n, 0); f.db.close();
});
test('production rejects plain HTTP even with local development flag', () => {
  assert.throws(() => createAuthCore({ db: new DatabaseSync(':memory:'), env: { ...env, NODE_ENV: 'production', SHEETLESS_PUBLIC_ORIGIN: 'http://localhost:3000', SHEETLESS_ALLOW_HTTP_LOCALHOST: '1' } }), { code: 'auth_config' });
});
