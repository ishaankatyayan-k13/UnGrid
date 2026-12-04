import { getStore } from '../../server/store';
import { backend } from '../../sheetless-stage1/Sheetless/src/backend.mjs';
import { createCalls } from '../../sheetless-stage1/Sheetless/src/call-server.mjs';
import { requireAccount, configuredOrigin } from '../../server/auth-http';

export const config = { api: { bodyParser: false, externalResolver: true } };
let calls;

export default async function handler(req, res) {
  const account = requireAccount(req, res);
  if (!account) return;
  const id = account.user.id;
  const origin = configuredOrigin();
  const store = getStore();

  const route = req.query.path.map(encodeURIComponent).join('/');
  const url = new URL(req.url, origin);
  if (route.startsWith('call/')) {
    calls ??= createCalls({ db: store.db, env: process.env });
    req.url = '/' + route + url.search;
    return calls(req, res, id, origin);
  }

  const headers = new Headers({ 'oai-authenticated-user-id': id });
  headers.set('oai-authenticated-user-email', account.user.email || '');
  headers.set('oai-authenticated-user-name', account.user.name || '');
  headers.set('oai-authenticated-user-given', account.user.givenName || '');
  headers.set('oai-authenticated-user-picture', account.user.picture || '');
  headers.set('oai-authenticated-account-type', account.user.accountType === 'team' ? 'team' : 'self');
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
