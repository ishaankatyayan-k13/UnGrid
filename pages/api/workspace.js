import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { activeAccount, checkTransport, loginPath } from '../../server/auth-http';

const documents = { home: 'index.html', business: 'business.html', excel: 'excel.html' };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'");
  if (!['GET','HEAD'].includes(req.method)) return res.status(405).end();
  const view = req.query.view;
  if (!Object.hasOwn(documents, view)) return res.status(404).end();
  const path = view === 'home' ? '/' : '/' + documents[view];
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query)) {
    if (key !== 'view' && typeof value === 'string') query.set(key, value);
  }
  const account = checkTransport(req) && activeAccount(req.headers.cookie);
  if (!account) return res.redirect(303, loginPath(path + (query.size ? '?' + query : '')));
  // The scope partitions browser-side data without exposing the login cookie or email.
  const scope = createHash('sha256').update(account.user.id).digest('hex');
  const source = await readFile(join(process.cwd(), 'sheetless-stage1/Sheetless/dist', documents[view]), 'utf8');
  const html = source.replace('<html lang="en">', '<html lang="en" data-account="' + scope + '">')
    .replace('<head>', '<head><base href="/"><script defer src="/account-controls.js"></script>');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(req.method === 'HEAD' ? undefined : html);
}
