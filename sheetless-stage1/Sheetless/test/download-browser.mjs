import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright-core';
import XLSX from '../dist/xlsx.full.min.js';

const base = process.env.SHEETLESS_TEST_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({ channel: 'chrome' });
async function download(page) {
  const event = page.waitForEvent('download');
  await page.locator('#downloadExcel').click();
  const file = await event;
  assert.match(file.suggestedFilename(), /^Ecommerce_Report_\d{4}-\d\d-\d\d\.xlsx$/);
  return readFile(await file.path());
}
try {
  const desktop = await browser.newContext();
  const mobile = await browser.newContext(devices['Pixel 7']);
  const pages = await Promise.all([desktop.newPage(), mobile.newPage()]);
  await Promise.all(pages.map(async (page, i) => {
    await page.goto(base);
    await page.evaluate(i => {
      state.sheet = { headers: ['Owner', 'Text'], types: ['text', 'text'], rows: [['User ' + i, '=1+1']] };
    }, i);
  }));
  const bytes = await Promise.all(pages.map(download));
  bytes.forEach((buf, i) => {
    const book = XLSX.read(buf);
    const sheet = book.Sheets[book.SheetNames[0]];
    assert.equal(sheet.A2.v, 'User ' + i);
    assert.equal(sheet.B2.t, 's');
    assert.equal(sheet.B2.f, undefined);
  });
  await download(pages[0]);
  await pages[0].evaluate(() => {
    state.sheet.rows = Array.from({length:50000}, (_, i) => ['Row ' + i, 'x'.repeat(64)]);
  });
  assert.ok((await download(pages[0])).length > 3000000);
  await pages[0].evaluate(() => { state.sheet.rows = Array(50000).fill(['x'.repeat(1000)]); });
  await pages[0].locator('#downloadExcel').click();
  await pages[0].getByText('This export is too large.', {exact:false}).waitFor();

  const business = await desktop.newPage();
  await business.goto(base + '/business.html');
  await business.getByRole('button', {name:'Data Management', exact:true}).click();
  const modelButton = business.locator('#downloadModel');
  // Hold the response to exercise the real disabled state on a slow network.
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await business.route('**/sample-workbook.xlsx', async route => {
    await gate;
    await route.fulfill({status:503, body:'Temporarily unavailable'});
  });
  await modelButton.click();
  assert.equal(await modelButton.isDisabled(), true);
  release();
  await business.getByText('Retry', {exact:true}).waitFor();
  await business.unroute('**/sample-workbook.xlsx');
  const retry = business.waitForEvent('download');
  await modelButton.click();
  assert.equal(await (await retry).failure(), null);
  await business.getByRole('link', {name:'Download directly'}).waitFor();

  // The public model still works without a cookie. Query-supplied user or
  // file selectors must never turn this URL into a private export.
  const api = base + '/api/download-excel';
  assert.equal((await fetch(api + '?user=another')).status, 400);
  assert.equal((await fetch(api, { headers:{origin:'https://other.invalid'} })).status, 403);
  assert.equal((await fetch(api, { method:'POST' })).status, 405);
  const model = await fetch(api);
  assert.equal(model.status, 200);
  assert.equal(model.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await model.arrayBuffer()), await readFile(new URL('../samples/Ecommerce-Profit-Model.xlsx', import.meta.url)));
  let status;
  for (let i=0; i<10; i++) {
    const response = await fetch(api);
    status = response.status;
    await response.arrayBuffer();
  }
  assert.equal(status, 429);
  await pages[1].evaluate(() => navigator.serviceWorker.ready);
  await pages[1].reload();
  await mobile.setOffline(true);
  await pages[1].reload();
  await pages[1].getByRole('heading', { name:"You're offline" }).waitFor();
  const cached = await pages[1].evaluate(async () => {
    const urls = [];
    for (const key of await caches.keys()) for (const req of await (await caches.open(key)).keys()) urls.push(req.url);
    return urls;
  });
  assert.ok(cached.length && cached.every(url => !/\/api\/|\.xlsx/.test(url)));
  console.log('Passed concurrent desktop/mobile exports, repeated downloads, literal text, 50,000 rows, cap, public model, rate limit and offline cache checks.');
} finally { await browser.close(); }
