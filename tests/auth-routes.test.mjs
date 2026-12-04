import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { openLocalStore } from '../sheetless-stage1/Sheetless/src/local-store.mjs';

const root = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const digest = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');

async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('Google account route boundary on the production server', { timeout: 90_000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'sheetless-auth-routes-'));
  const port = await freePort();
  const host = `sheetless.test:${port}`;
  const origin = `https://${host}`;
  const db = openLocalStore(dir).db;
  const migration = await readFile(new URL('../server/migrations/001-auth.sql', import.meta.url), 'utf8');
  db.exec(migration);
  const now = Date.now();
  const alice = { id: randomUUID(), email: 'alice@example.test', name: 'Alice Test', token: token() };
  const bob = { id: randomUUID(), email: 'bob@example.test', name: 'Bob Test', token: token() };
  for (const user of [alice, bob]) {
    db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?,NULL,?,?,?)').run(
      user.id, `google-${user.id}`, user.email, user.name, user.name, '', now, now, now);
    db.prepare('INSERT INTO auth_sessions VALUES (?,?,?,?,?,?,?,?,?)').run(
      randomUUID(), user.id, digest(user.token), null, null, now, now, now + 7 * 86400000, now + 30 * 86400000);
  }
  db.close();

  const logs = [];
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', SHEETLESS_DATA: dir,
      SHEETLESS_PUBLIC_ORIGIN: origin, SHEETLESS_TRUST_PROXY: '1',
      GOOGLE_CLIENT_ID: 'route-test-client', GOOGLE_CLIENT_SECRET: 'route-test-secret' },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  child.stdout.on('data', part => logs.push(String(part)));
  child.stderr.on('data', part => logs.push(String(part)));
  t.after(async () => {
    child.kill();
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), delay(3000)]);
    await rm(dir, { recursive: true, force: true });
  });

  async function hit(path, { method = 'GET', account, headers = {}, body } = {}) {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = httpRequest({ hostname: '127.0.0.1', port, path, method, headers: {
        Host: host, 'X-Forwarded-Proto': 'https',
        ...(account ? { Cookie: `sheetless_auth=${account.token}` } : {}),
        ...(payload ? { Origin: origin, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers,
      } }, res => {
        const chunks = [];
        res.on('data', part => chunks.push(part));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject);
      req.end(payload);
    });
  }

  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (child.exitCode !== null) break;
    try { await hit('/login'); ready = true; break; } catch { await delay(250); }
  }
  assert.ok(ready, `production server did not start:\n${logs.join('').slice(-3000)}`);

  for (const path of ['/', '/index.html', '/excel.html', '/business.html',
    '/workspace-assets/excel.html', '/workspace-assets/business.html']) {
    const anon = await hit(path);
    assert.equal(anon.status, 303, `${path} must require a login`);
    assert.match(anon.headers.location, /^\/login\?returnTo=/);
    const signed = await hit(path, { account: alice });
    assert.equal(signed.status, 200, `${path} must open for a signed-in user`);
    assert.match(signed.body, new RegExp(`data-account="${digest(alice.id)}"`));
    assert.match(signed.headers['cache-control'], /no-store/);
  }
  for (const path of ['/workspace-assets/index.html', '/workspace-assets/excel-shell.js']) {
    const result = await hit(path);
    assert.notEqual(result.status, 200, `${path} must not expose an account-free document`);
  }

  assert.equal((await hit('/api/me')).status, 401);
  assert.equal((await hit('/api/library', { headers: { 'oai-authenticated-user-id': alice.id } })).status, 401);
  const me = await hit('/api/me', { account: alice, headers: { 'oai-authenticated-user-id': bob.id,
    'oai-authenticated-user-email': bob.email } });
  assert.equal(me.status, 200);
  assert.equal(JSON.parse(me.body).name, alice.email);
  assert.equal((await hit('/api/auth/status', { account: alice })).status, 200);

  const project = { kind: 'project', name: 'Alice private project', original: { headers: ['A'] }, steps: [] };
  const created = await hit('/api/library', { method: 'POST', account: alice, body: project });
  assert.equal(created.status, 200, created.body);
  const id = JSON.parse(created.body).id;
  assert.equal((await hit(`/api/library/${id}`, { account: bob })).status, 404);
  assert.equal(JSON.parse((await hit('/api/library', { account: bob })).body).length, 0);
  assert.equal(JSON.parse((await hit('/api/library', { account: alice })).body).length, 1);

  for (const badOrigin of [undefined, 'https://evil.test']) {
    const denied = await hit('/api/preferences', { method: 'POST', account: alice,
      headers: { Origin: badOrigin ?? '' }, body: { preferences: { theme: 'dark' } } });
    assert.equal(denied.status, 403, `CSRF origin ${badOrigin ?? '(missing)'}`);
  }
  const pref = await hit('/api/preferences', { method: 'POST', account: alice,
    body: { preferences: { theme: 'dark' } } });
  assert.equal(pref.status, 200);
  assert.equal(JSON.parse((await hit('/api/preferences', { account: bob })).body).preferences, null);

  const logout = await hit('/api/auth/logout', { method: 'POST', account: alice,
    headers: { Origin: origin } });
  assert.equal(logout.status, 204);
  assert.match(logout.headers['set-cookie'][0], /Max-Age=0/);
  assert.equal((await hit('/api/auth/status', { account: alice })).status, 401);
  assert.equal((await hit('/api/library', { account: alice })).status, 401);
  assert.equal((await hit('/api/auth/status', { account: bob })).status, 200);
  assert.equal((await hit('/api/auth/callback?state=fake&code=fake')).status, 303);
  assert.equal((await hit('/api/auth/status', { account: alice })).status, 401);
});
