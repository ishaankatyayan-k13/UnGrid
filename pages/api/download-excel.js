import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import { getStore } from '../../server/store';

import { requireAccount } from '../../server/auth-http';

export const config = { api: { bodyParser: false, responseLimit: false } };
const digest = value => createHash('sha256').update(value).digest('hex');

// The only server workbook is the public, prebuilt demo. Private workbook
// cells never enter this endpoint, and no request parameter selects a file.
export default async function download(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  const account = requireAccount(req, res);
  if (!account) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  if (Object.keys(req.query).length) return res.status(400).end('This report needs no parameters.');
  const host = req.headers.host;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const origin = process.env.SHEETLESS_PUBLIC_ORIGIN || (local ? 'http://' : 'https://') + host;
  if (new URL(origin).host !== host || (!local && !req.socket.encrypted && req.headers['x-forwarded-proto'] !== 'https') ||
      (req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') {
    return res.status(403).end('Open the workbook on this site.');
  }
  let file;
  try {
    const { db } = getStore();
    const now = Date.now();
    const ip = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress : req.socket.remoteAddress;
    const peer = digest(String(ip));
    const user = digest(account.user.id);
    db.exec('CREATE TABLE IF NOT EXISTS download_window(peer TEXT, user TEXT, time INTEGER); BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM download_window WHERE time <= ?').run(now - 60000);
      const { count } = db.prepare('SELECT count(*) AS count FROM download_window WHERE peer = ? OR user = ?').get(peer, user);
      if (count >= 10) {
        db.exec('ROLLBACK');
        res.setHeader('Retry-After', '60');
        return res.status(429).end('Try again in one minute.');
      }
      db.prepare('INSERT INTO download_window VALUES (?, ?, ?)').run(peer, user, now);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    file = await open(join(process.cwd(), 'sheetless-stage1/Sheetless/samples/Ecommerce-Profit-Model.xlsx'), 'r');
    const { size } = await file.stat();
    if (size > 32 * 1024 * 1024) return res.status(413).end('Workbook exceeds the download limit.');
    const timestamp = new Date(now).toISOString();
    const filename = 'Ecommerce_Report_' + timestamp.slice(0, 10) + '.xlsx';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
    res.setHeader('Content-Length', size);
    await pipeline(file.createReadStream(), res);
    console.info(JSON.stringify({ event: 'excel-download', user, timestamp, filename }));
  } catch {
    if (!res.headersSent && !res.destroyed) res.status(503).end('Download unavailable. Please retry.');
  } finally { await file?.close(); }
}
