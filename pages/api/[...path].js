import { join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { backend } from '../../sheetless-stage1/Sheetless/src/backend.mjs';
import { createCalls } from '../../sheetless-stage1/Sheetless/src/call-server.mjs';
import { openLocalStore } from '../../sheetless-stage1/Sheetless/src/local-store.mjs';
import { session } from '../../server/session';

export const config = { api: { bodyParser: false, externalResolver: true } };
let store;
let calls;

export default async function handler(req, res) {
  const host = req.headers.host;
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host);
  const origin = process.env.SHEETLESS_PUBLIC_ORIGIN || (local ? 'http://' : 'https://') + host;
  if (new URL(origin).host !== host) return res.status(403).end();

  const dir = process.env.SHEETLESS_DATA || (process.env.VERCEL
    ? join(tmpdir(), 'sheetless')
    : join(homedir(), '.ungrid'));
  store ??= openLocalStore(dir);
  const { id, cookie } = session(req.headers.cookie, origin.startsWith('https:'));
  res.setHeader('Set-Cookie', cookie);

  const route = req.query.path.map(encodeURIComponent).join('/');
  const url = new URL(req.url, origin);
  if (route.startsWith('call/')) {
    calls ??= createCalls({ db: store.db, env: process.env });
    req.url = '/' + route + url.search;
    return calls(req, res, id, origin);
  }

  const headers = new Headers({ 'oai-authenticated-user-id': id });
  for (const name of ['origin', 'content-type']) {
    if (req.headers[name]) headers.set(name, req.headers[name]);
  }
  const request = new Request(origin + '/api/' + route + url.search, {
    method: req.method,
    headers,
    ...(req.method === 'POST' && { body: req, duplex: 'half' }),
  });
  const result = await backend(request, {
    LOCAL: true, BUCKET: store.bucket, GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL, ICE_SERVERS: process.env.ICE_SERVERS,
    MODEL_NAME: process.env.SHEETLESS_MODEL,
    MODEL_ENDPOINT: process.env.SHEETLESS_MODEL && 'http://127.0.0.1:11434/api/chat',
  });
  res.writeHead(result.status, Object.fromEntries(result.headers));
  res.end(Buffer.from(await result.arrayBuffer()));
}
