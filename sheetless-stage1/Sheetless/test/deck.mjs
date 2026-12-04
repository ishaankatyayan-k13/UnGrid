import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { entitlementsFor, hasEntitlement, normalizeAccountType } from '../src/entitlements.mjs';
import { backend } from '../src/backend.mjs';

const require = createRequire(import.meta.url);
const { createBusyLock, createDeckStore, isInsideSafeCorridor } = require('../dist/deck-core.js');

test('busyLock ref-counts multiple locks, ignores duplicate unlocks, and runs onIdle on last release', () => {
  let idleCount = 0;
  const states = [];
  const lock = createBusyLock({
    safetyTimeoutMs: 5000,
    onChange: s => states.push(s),
    onIdle: () => idleCount++
  });

  const rel1 = lock.acquire('upload', { kind: 'task' });
  const rel2 = lock.acquire('dropdown', { kind: 'ui' });
  assert.equal(lock.isLocked(), true);
  assert.equal(lock.hasTaskLock(), true);
  assert.equal(lock.count(), 2);

  rel1();
  assert.equal(lock.isLocked(), true);
  assert.equal(lock.hasTaskLock(), false);
  assert.equal(idleCount, 0);

  // Double-release is safe no-op
  rel1();
  assert.equal(lock.count(), 1);

  rel2();
  assert.equal(lock.isLocked(), false);
  assert.equal(lock.count(), 0);
  assert.equal(idleCount, 1);
});

test('busyLock.withLock always releases lock in finally even when task throws', async () => {
  let idleCount = 0;
  const lock = createBusyLock({ onIdle: () => idleCount++ });

  await assert.rejects(
    lock.withLock('export-xlsx', async () => {
      assert.equal(lock.isLocked(), true);
      assert.equal(lock.hasTaskLock(), true);
      throw new Error('Disk full');
    }),
    /Disk full/
  );

  assert.equal(lock.isLocked(), false);
  assert.equal(lock.hasTaskLock(), false);
  assert.equal(idleCount, 1);
});

test('busyLock safety timeout auto-releases stuck locks', async () => {
  let idleCount = 0;
  const lock = createBusyLock({ safetyTimeoutMs: 40, onIdle: () => idleCount++ });
  lock.lock('stuck-drag', { reason: 'stuck drag' });
  assert.equal(lock.isLocked(), true);
  await new Promise(r => setTimeout(r, 80));
  assert.equal(lock.isLocked(), false);
  assert.equal(idleCount, 1);
});

test('deck state machine prevents invalid collapses when pinned or locked and steps cleanly on Escape', () => {
  const store = createDeckStore({ initialBehavior: 'auto', initialPinned: false });
  assert.equal(store.getState().state, 'collapsed');

  store.dispatch({ type: 'REVEAL' });
  assert.equal(store.getState().state, 'revealed');

  store.dispatch({ type: 'OPEN_TOPIC', topic: 'Home' });
  assert.equal(store.getState().state, 'expanded');
  assert.equal(store.getState().activeTopic, 'Home');

  // Cannot collapse while locked
  store.dispatch({ type: 'LOCK_CHANGE', locked: true, busy: false });
  store.dispatch({ type: 'COLLAPSE' });
  assert.equal(store.getState().state, 'expanded');

  // Escape steps expanded -> revealed -> collapsed once unlocked
  store.dispatch({ type: 'LOCK_CHANGE', locked: false, busy: false });
  store.dispatch({ type: 'ESCAPE' });
  assert.equal(store.getState().state, 'revealed');
  assert.equal(store.getState().activeTopic, null);
  store.dispatch({ type: 'ESCAPE' });
  assert.equal(store.getState().state, 'collapsed');

  // Pinning & Always visible behavior
  store.dispatch({ type: 'TOGGLE_PIN' });
  assert.equal(store.getState().state, 'pinned');
  store.dispatch({ type: 'COLLAPSE' });
  assert.equal(store.getState().state, 'pinned');
  store.dispatch({ type: 'SET_BEHAVIOR', behavior: 'always' });
  store.dispatch({ type: 'SET_PIN', pinned: false });
  assert.equal(store.getState().state, 'pinned');
  store.dispatch({ type: 'SET_BEHAVIOR', behavior: 'auto' });
  assert.equal(store.getState().state, 'collapsed');
});

test('isInsideSafeCorridor protects diagonal motion from topic to ribbon', () => {
  const ribbonRect = { left: 100, right: 900, top: 44, bottom: 112 };
  const prev = { x: 250, y: 20 };
  // Moving diagonally down-right toward the ribbon
  assert.equal(isInsideSafeCorridor(prev, { x: 320, y: 36 }, ribbonRect), true);
  // Moving upward away from the ribbon
  assert.equal(isInsideSafeCorridor(prev, { x: 250, y: 8 }, ribbonRect), false);
});

test('entitlements gate Team features on client and backend.mjs enforces 403 for Self accounts', async () => {
  assert.equal(normalizeAccountType(null), 'self');
  assert.equal(hasEntitlement('self', 'team.workspace'), false);
  assert.equal(hasEntitlement('team', 'team.workspace'), true);
  assert.equal(entitlementsFor('self').label, 'Self account');

  const bucket = {
    async get() { return null; },
    async put() {},
    async list() { return { objects: [] }; },
    async delete() {}
  };
  const req = new Request('https://example.test/api/rooms/create', {
    method: 'POST',
    headers: {
      origin: 'https://example.test',
      'content-type': 'application/json',
      'oai-authenticated-user-id': 'user-1',
      'oai-authenticated-account-type': 'self'
    },
    body: JSON.stringify({ name: 'Alice' })
  });
  const res = await backend(req, { BUCKET: bucket });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.match(body.error, /Team accounts/);
});
