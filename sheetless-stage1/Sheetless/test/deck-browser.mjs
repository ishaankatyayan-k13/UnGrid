import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const port = 4543;
const base = 'http://127.0.0.1:' + port;
const child = spawn(process.execPath, ['preview.mjs'], {
  windowsHide: true,
  stdio: 'ignore',
  env: { ...process.env, PORT: String(port), SHEETLESS_DATA: await mkdtemp(join(tmpdir(), 'sheetless-deck-')) }
});

let browser;
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }

  browser = await chromium.launch({ channel: 'chrome', headless: true });

  // 1. Desktop cursor interactions, safe corridor, busy locks, keyboard & reduced motion
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(base);
  // Default state is collapsed; grid gets full viewport height without top bar push
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');
  const gridHeightCollapsed = await page.evaluate(() => document.querySelector('.worksheet').getBoundingClientRect().height);
  assert.ok(gridHeightCollapsed > 700, 'Worksheet uses full screen height when collapsed');

  // Rapid cursor flick across top edge does NOT reveal Deck
  await page.mouse.move(400, 2);
  await page.waitForTimeout(25);
  await page.mouse.move(400, 320);
  await page.waitForTimeout(160);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');

  // Reveal on top-edge hover after intent delay
  await page.mouse.move(400, 3);
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'revealed');

  // Open topic & move diagonally toward ribbon (safe corridor)
  const homeBtn = page.locator('#sheetlessDeck').getByRole('menuitem', { name: 'Home' });
  await homeBtn.click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'expanded');
  const box = await homeBtn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + 80, box.y + 42); // diagonal into ribbon
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'expanded');

  // Open dropdown (Font) and leave Deck: must NOT collapse while dropdown is open
  await page.locator('#deckRibbon').getByRole('menuitem', { name: /Font/ }).click();
  await page.locator('#deckDropdown').waitFor({ state: 'visible' });
  await page.mouse.move(500, 500);
  await page.waitForTimeout(680);
  assert.notEqual(await page.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');

  // Select Serif -> dropdown closes; cursor is outside -> collapses after grace period
  await page.locator('#deckDropdown').getByRole('menuitemradio', { name: 'Editorial Serif' }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.font), 'serif');
  await page.waitForTimeout(680);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');

  // Re-reveal via hover and hold task lock (simulating async export/upload) -> stays open & busy hairline active
  await page.mouse.move(400, 3);
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'revealed');
  await page.evaluate(() => {
    window.__testRelease = window.SheetlessDeck.acquire('test-export', { kind: 'task' });
  });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckBusy), 'true');
  await page.mouse.move(500, 500);
  await page.waitForTimeout(650);
  assert.notEqual(await page.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');

  // Release task lock -> hides after grace period
  await page.evaluate(() => window.__testRelease());
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckBusy), 'false');
  await page.waitForTimeout(680);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');

  // Real Excel download via Deck does not error and returns to idle
  await page.keyboard.press('F10');
  await page.locator('#sheetlessDeck').getByRole('menuitem', { name: 'File' }).click();
  const dlPromise = page.waitForEvent('download');
  await page.locator('#deckRibbon').getByRole('menuitem', { name: 'Download .xlsx' }).click();
  const dl = await dlPromise;
  assert.ok(dl.suggestedFilename().endsWith('.xlsx'));
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckBusy), 'false');

  // Keyboard-only flow: Escape closes topic, Escape collapses; Ctrl+/ focuses search
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'revealed');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');
  await page.keyboard.press('Control+/');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'deckSearch');
  await page.locator('#deckSearch').fill('Gridlines');
  await page.locator('#deckSearchResults').waitFor({ state: 'visible' });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');

  // Profile avatar menu & greeting
  await page.click('#deckAvatarBtn');
  await page.locator('#deckProfileMenu').waitFor({ state: 'visible' });
  assert.match(await page.locator('#deckProfileMenu').innerText(), /Good (morning|afternoon|evening)/);
  await page.keyboard.press('Escape');

  await ctx.close();

  // 2. Touch device handle behavior
  const touchCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const touchPage = await touchCtx.newPage();
  await touchPage.goto(base);
  assert.equal(await touchPage.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');
  await touchPage.locator('#deckHandle').tap();
  assert.equal(await touchPage.evaluate(() => document.documentElement.dataset.deckState), 'revealed');
  await touchPage.touchscreen.tap(200, 500);
  assert.equal(await touchPage.evaluate(() => document.documentElement.dataset.deckState), 'collapsed');
  await touchCtx.close();

  // 3. Reduced motion mode
  const rmCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(base);
  assert.equal(await rmPage.evaluate(() => document.documentElement.dataset.motion), 'reduced');
  await rmPage.keyboard.press('F10');
  assert.equal(await rmPage.evaluate(() => document.documentElement.dataset.deckState), 'revealed');
  await rmCtx.close();

  assert.deepEqual(errors, []);
  console.log('Deck E2E suite PASSED: collapsed default, rapid flick ignore, hover reveal, safe corridor, dropdown/task locks, Excel export, keyboard navigation, touch handle, reduced motion.');
} finally {
  await browser?.close();
  child.kill();
}
