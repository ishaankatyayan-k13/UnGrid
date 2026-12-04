import fs from 'node:fs/promises';
import {build} from 'esbuild';
await Promise.all(['business.html','business.css'].map(n=>fs.copyFile('src/bi/'+n,'dist/'+n)));
await build({entryPoints:['src/bi/ui.js'],bundle:true,minify:true,format:'iife',outfile:'dist/business.js'});
await fs.writeFile('dist/excel-shell.js','window.sheetlessExcelMarkup='+JSON.stringify(await fs.readFile('dist/excel.html','utf8'))+';');
await build({entryPoints:['src/excel-editor.js'],bundle:true,minify:true,format:'iife',outfile:'dist/excel-editor.js',legalComments:'inline',loader:{'.svg':'dataurl','.woff2':'dataurl','.ttf':'dataurl'},define:{'process.env.NODE_ENV':'"production"'}});
await build({entryPoints:['src/call-room.js'],bundle:true,minify:true,format:'iife',outfile:'dist/call-room.bundle.js',legalComments:'inline'});
const names=(await fs.readdir('dist',{withFileTypes:true})).filter(f=>f.isFile()).map(f=>f.name);
const assets=Object.fromEntries(await Promise.all(names.map(async n=>[n,await fs.readFile('dist/'+n,'utf8')])));
assets['sample-workbook.xlsx']=(await fs.readFile('samples/Ecommerce-Profit-Model.xlsx')).toString('base64');
const source=await fs.readFile('src/backend.mjs','utf8');
const dispatch=await fs.readFile('src/dispatch.mjs','utf8');
await fs.mkdir('dist/server',{recursive:true});
await fs.copyFile('src/entitlements.mjs','dist/server/entitlements.mjs');
await fs.mkdir('dist/.openai',{recursive:true});
try { await fs.copyFile('.openai/hosting.json','dist/.openai/hosting.json'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
await fs.writeFile('dist/server/index.js',source+'\nconst assets='+JSON.stringify(assets)+';\n'+dispatch);

