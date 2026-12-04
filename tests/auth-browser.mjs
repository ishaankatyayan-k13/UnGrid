// Run after npm run build, with Chrome and OpenSSL installed.
import assert from 'node:assert/strict';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import next from 'next';
import { chromium } from '../sheetless-stage1/Sheetless/node_modules/playwright-core/index.mjs';
import { openLocalStore } from '../sheetless-stage1/Sheetless/src/local-store.mjs';

const dir = mkdtempSync(join(tmpdir(), 'ungrid-auth-browser-'));
const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
execFileSync(existsSync(gitSSL) ? gitSSL : 'openssl', ['req','-x509','-newkey','rsa:2048',
  '-nodes','-days','1','-subj','/CN=localhost','-keyout','key.pem','-out','cert.pem'], {cwd:dir,stdio:'ignore'});
let handle;
const server = createServer({key:readFileSync(join(dir,'key.pem')),cert:readFileSync(join(dir,'cert.pem'))},
  (req,res) => handle(req,res));
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = 'https://127.0.0.1:' + server.address().port;
Object.assign(process.env, { GOOGLE_CLIENT_ID:'browser-test', GOOGLE_CLIENT_SECRET:'test-only',
  SHEETLESS_PUBLIC_ORIGIN:origin, SHEETLESS_DATA:dir });
const app = next({dev:false});
let browser;
try {
  await app.prepare();
  handle = app.getRequestHandler();
  // Provision a fixture directly in the isolated database. No identity provider
  // substitution or test-login route exists in the running application.
  const {db} = openLocalStore(dir);
  db.exec(readFileSync(new URL('../server/migrations/001-auth.sql', import.meta.url),'utf8'));
  const now = Date.now(), uid = randomUUID(), token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO auth_users VALUES (?,?,?,?,?,?,NULL,?,?,?)')
    .run(uid,'fixture-sub','tester@example.invalid','Test User','Test','',now,now,now);
  db.prepare('INSERT INTO auth_sessions VALUES (?,?,?,NULL,NULL,?,?,?,?)')
    .run(randomUUID(),uid,createHash('sha256').update(token).digest('hex'),now,now,now+1800000,now+43200000);
  db.close();
  browser = await chromium.launch({channel:'chrome'});
  const context = await browser.newContext({ignoreHTTPSErrors:true});
  const home = await context.newPage();
  await home.goto(origin + '/business.html?tab=reports');
  await home.getByRole('button',{name:'Continue with Google'}).waitFor();
  assert.equal(new URL(home.url()).searchParams.get('returnTo'), '/business.html?tab=reports');
  await context.addCookies([{url:origin,name:'sheetless_auth',value:token,httpOnly:true,secure:true,sameSite:'Lax'}]);
  const business = await context.newPage();
  await Promise.all([home.goto(origin),business.goto(origin+'/business.html')]);
  await business.getByRole('button',{name:'Sign out of UnGrid'}).waitFor();
  await home.locator('#downloadExcel').waitFor();
  const file = home.waitForEvent('download');
  await home.locator('#downloadExcel').click();
  assert.equal(await (await file).failure(),null);
  await home.getByRole('button',{name:'Sign out of UnGrid'}).click();
  await Promise.all([home.waitForURL('**/login?**'),business.waitForURL('**/login?**')]);
  assert.equal((await context.request.get(origin+'/api/library')).status(),401);
  console.log('Chrome passed HTTPS login return, signed-in workspace and business pages, workbook download, and cross-tab logout.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await app.close();
}
