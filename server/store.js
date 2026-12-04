import { join } from 'node:path';
import { homedir } from 'node:os';
import { openLocalStore } from '../sheetless-stage1/Sheetless/src/local-store.mjs';

let store;
export function getStore() {
  if (process.env.VERCEL) {
    throw Error('Google accounts require a shared persistent database. Use the single-instance SQLite deployment.');
  }
  const dir = process.env.SHEETLESS_DATA || join(homedir(), '.ungrid');
  return store ??= openLocalStore(dir);
}
