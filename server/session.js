import { randomBytes } from 'node:crypto';

export function session(header, secure) {
  const id = header?.match(/(?:^|;\s*)sheetless_preview=([a-f0-9]{64})(?:;|$)/)?.[1]
    ?? randomBytes(32).toString('hex');
  const cookie = 'sheetless_preview=' + id + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000'
    + (secure ? '; Secure' : '');
  return { id, cookie };
}
