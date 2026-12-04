import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const url='http://127.0.0.1:4517';const child=spawn(process.execPath,['preview.mjs'],{windowsHide:true,stdio:'ignore',env:{...process.env,PORT:'4517',SHEETLESS_DATA:await mkdtemp(join(tmpdir(),'sheetless-bi-'))}});
let b;
try{
 for(let i=0;i<100;i++){try{if((await fetch(url)).ok)break}catch{}await new Promise(r=>setTimeout(r,100))}
 b=await chromium.launch({channel:'chrome',headless:true});
 const page=await b.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.keyboard.press('F10');await page.locator('#sheetlessDeck').getByRole('menuitem',{name:'Review'}).click();await page.locator('#deckRibbon').getByRole('menuitem',{name:'Business intelligence'}).click();
 await page.locator('#demo').click();assert.match(await page.locator('article').innerText(),/1,?501/);await page.locator('#approve').click();
 assert.match(await page.locator('article').innerText(),/79,452/);
 for(let i=0;i<17;i++){await page.locator('[data-page="'+i+'"]').click();assert.ok((await page.locator('article').innerText()).length>40)}
 await page.locator('[data-page="0"]').click();await page.locator('[data-filter=channel]').selectOption('Organic');assert.match(await page.locator('article').innerText(),/Unavailable/);await page.locator('#clearFilters').click();
 await page.locator('[data-page="2"]').click();await page.locator('[data-sim=price]').fill('10');await page.locator('[data-sim=price]').press('Tab');
 await page.locator('[data-page="12"]').click();await page.locator('#question').fill('Which product is costing me money?');await page.getByRole('button',{name:'Ask',exact:true}).click();assert.match(await page.locator('article').innerText(),/Canvas Weekender/);
 await page.locator('[data-page="13"]').click();await page.locator('#action0').selectOption('Saved');await page.locator('#note0').fill('Check quotes');await page.locator('#note0').press('Tab');
 await page.locator('[data-page="15"]').click();await page.locator('#saveLocal').click();await page.locator('#restore').waitFor();await page.reload();await page.locator('#restore').click();await page.locator('[data-page="13"]').click();assert.equal(await page.locator('#note0').inputValue(),'Check quotes');
 await page.locator('[data-page="10"]').click();await page.locator('#fcField').selectOption('net profit');await page.locator('#horizon').selectOption('7');assert.match(await page.locator('article').innerText(),/Baseline forecast/);
 await page.locator('[data-page="9"]').click();assert.match(await page.locator('article').innerText(),/Cash ledger/);
 await page.locator('[data-page="14"]').click();for(const id of ['csv','xlsx']){const download=page.waitForEvent('download');await page.locator('#'+id).click();assert.equal((await download).suggestedFilename(),'Sheetless-report.'+id)}
 await page.locator('[data-page="15"]').click();await page.locator('#upload').setInputFiles(['samples/Ecommerce-Profit-Model.xlsx']);await page.locator('#review').click();await page.locator('#approve').click();assert.match(await page.locator('article').innerText(),/79,452/);
 await page.setViewportSize({width:390,height:844});await page.locator('#menu').click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.equal((await page.request.get(url+'/sample-workbook.xlsx')).status(),200);
 assert.deepEqual(errors,[]);console.log('All 17 modules, demo, workbook upload, filters, scenario, analyst, task state, two downloads and mobile width passed.');
}finally{await b?.close();child.kill()}
