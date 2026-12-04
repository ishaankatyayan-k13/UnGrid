import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { session } from '../server/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const html = await readFile(join(process.cwd(), 'sheetless-stage1/Sheetless/dist/index.html'));
  const { cookie } = session(request.headers.get('cookie'), new URL(request.url).protocol === 'https:');
  return new Response(html, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Set-Cookie': cookie,
  } });
}
