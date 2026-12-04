import fs from 'node:fs/promises';
import path from 'node:path';

const distDir = process.argv[2] || 'dist';
const outFile = process.argv[3] || 'Sheetless-Infinite.html';

let html = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');

const cssMatches = [...html.matchAll(/<link\s+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)];
for (const m of cssMatches) {
  const rel = m[1].replace(/^\.\//, '');
  const css = await fs.readFile(path.join(distDir, rel), 'utf8');
  const safeCss = css.replace(/<\/style/gi, '<\\/style');
  html = html.replace(m[0], `<style>\n${safeCss}\n</style>`);
}

const jsMatches = [...html.matchAll(/<script\s+type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g)];
for (const m of jsMatches) {
  const rel = m[1].replace(/^\.\//, '');
  const js = await fs.readFile(path.join(distDir, rel), 'utf8');
  // Move inline classic-compatible bundle right before </body> so file:// works without CORS module blocks!
  const safeJs = js.replace(/<\/script/gi, '<\\/script');
  html = html.replace(m[0], '');
  html = html.replace('</body>', `<script>\n${safeJs}\n</script>\n</body>`);
}

await fs.writeFile(outFile, html, 'utf8');
console.log(`Created portable standalone app: ${outFile} (${Buffer.byteLength(html)} bytes)`);
