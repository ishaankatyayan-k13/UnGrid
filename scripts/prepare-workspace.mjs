import { copyFile, mkdir, readdir } from 'node:fs/promises';

const source = 'sheetless-stage1/Sheetless';
const target = 'public/workspace-assets';
await mkdir(target, { recursive: true });
for (const entry of await readdir(source + '/dist', { withFileTypes: true })) {
  if (entry.isFile() && /\.(js|css|html)$/.test(entry.name) && entry.name !== 'index.html') {
    await copyFile(source + '/dist/' + entry.name, target + '/' + entry.name);
  }
}
await copyFile(source + '/samples/Ecommerce-Profit-Model.xlsx', target + '/sample-workbook.xlsx');
