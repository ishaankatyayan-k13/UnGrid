import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';

export function openLocalStore(dir) {
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const keyPath=dir+'/storage.key';
  try{fs.writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
  const key=fs.readFileSync(keyPath);
  const db=new DatabaseSync(dir+'/preview.sqlite');
  db.exec('CREATE TABLE IF NOT EXISTS objects (k TEXT PRIMARY KEY, value BLOB, meta TEXT)');
  const bucket={
    async put(k,v,opts={}){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);const ct=Buffer.concat([cipher.update(v,'utf8'),cipher.final()]);db.prepare('INSERT OR REPLACE INTO objects VALUES (?,?,?)').run(k,Buffer.concat([iv,cipher.getAuthTag(),ct]),JSON.stringify(opts.customMetadata||{}));},
    async get(k){const row=db.prepare('SELECT value FROM objects WHERE k=?').get(k);if(!row)return null;const b=Buffer.from(row.value),dec=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));dec.setAuthTag(b.subarray(12,28));const raw=Buffer.concat([dec.update(b.subarray(28)),dec.final()]);return {json:async()=>JSON.parse(raw)};},
    async list({prefix}){return {objects:db.prepare('SELECT k,meta FROM objects WHERE substr(k,1,?)=? ORDER BY k').all(prefix.length,prefix).map(r=>({key:r.k,customMetadata:JSON.parse(r.meta)}))};},
    async delete(k){db.prepare('DELETE FROM objects WHERE k=?').run(k);}
  };
  return {db, bucket};
}
