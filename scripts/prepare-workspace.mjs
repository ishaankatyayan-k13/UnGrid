import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';

const source = 'sheetless-stage1/Sheetless';
const target = 'public/workspace-assets';
await mkdir(target, { recursive: true });
// Private HTML pages are served by authenticated route handlers. Clear
// their former generated copies when upgrading an existing checkout.
for (const obsolete of ['index.html', 'excel.html', 'business.html', 'excel-shell.js', 'sample-workbook.xlsx']) {
  await rm(target + '/' + obsolete, { force: true });
}
for (const entry of await readdir(source + '/dist', { withFileTypes: true })) {
  if (entry.isFile() && /\.(js|css)$/.test(entry.name) && entry.name !== 'excel-shell.js') {
    await copyFile(source + '/dist/' + entry.name, target + '/' + entry.name);
  }
}
