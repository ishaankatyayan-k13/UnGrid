import http from 'node:http';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import app from './dist/server/index.js';
import {createCalls} from './src/call-server.mjs';
const port=Number(process.env.PORT||4180);
const publicOrigin=process.env.SHEETLESS_PUBLIC_ORIGIN?new URL(process.env.SHEETLESS_PUBLIC_ORIGIN):null;
if(publicOrigin&&(publicOrigin.protocol!=='https:'||publicOrigin.origin!==process.env.SHEETLESS_PUBLIC_ORIGIN))throw Error('SHEETLESS_PUBLIC_ORIGIN must be an HTTPS origin without a path.');
const allowedHosts=publicOrigin?[publicOrigin.host]:['localhost:'+port,'127.0.0.1:'+port];
const dir=process.env.SHEETLESS_DATA||'.local';
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const keyPath=dir+'/storage.key';
try{fs.writeFileSync(keyPath,randomBytes(32),{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
const key=fs.readFileSync(keyPath);
const db=new DatabaseSync(dir+'/preview.sqlite');
const calls=createCalls({db,stage:Number(process.argv.find(x=>/^--stage=[123]$/.test(x))?.slice(-1)||3)});
db.exec('CREATE TABLE IF NOT EXISTS objects (k TEXT PRIMARY KEY, value BLOB, meta TEXT)');
const bucket={
  async put(k,v,opts={}){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);const ct=Buffer.concat([cipher.update(v,'utf8'),cipher.final()]);db.prepare('INSERT OR REPLACE INTO objects VALUES (?,?,?)').run(k,Buffer.concat([iv,cipher.getAuthTag(),ct]),JSON.stringify(opts.customMetadata||{}));},
  async get(k){const row=db.prepare('SELECT value FROM objects WHERE k=?').get(k);if(!row)return null;const b=Buffer.from(row.value),dec=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));dec.setAuthTag(b.subarray(12,28));const raw=Buffer.concat([dec.update(b.subarray(28)),dec.final()]);return {json:async()=>JSON.parse(raw)};},
  async list({prefix}){return {objects:db.prepare('SELECT k,meta FROM objects WHERE substr(k,1,?)=? ORDER BY k').all(prefix.length,prefix).map(r=>({key:r.k,customMetadata:JSON.parse(r.meta)}))};},
  async delete(k){db.prepare('DELETE FROM objects WHERE k=?').run(k);}
};
http.createServer(async(req,res)=>{
  try{
    if(!allowedHosts.includes(req.headers.host)){res.writeHead(403).end();return;}
    const base=publicOrigin?.origin||'http://'+req.headers.host;
    const id=req.headers.cookie?.match(/(?:^|; )sheetless_preview=([a-f0-9]{64})(?:;|$)/)?.[1]||randomBytes(32).toString('hex');
    const cookie='sheetless_preview='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000'+(publicOrigin?'; Secure':'');
    if(req.url.startsWith('/call/')){res.setHeader('Set-Cookie',cookie);await calls(req,res,id);return;}
    const h=new Headers({'oai-authenticated-user-id':id});
    for(const k of ['origin','content-type'])if(req.headers[k])h.set(k,req.headers[k]);
    const request=new Request(new URL(req.url,base),{method:req.method,headers:h,...(req.method==='POST'?{body:req,duplex:'half'}:{})});
    const result=await app.fetch(request,{LOCAL:true,BUCKET:bucket,GROQ_API_KEY:process.env.GROQ_API_KEY,GROQ_MODEL:process.env.GROQ_MODEL,MODEL_ENDPOINT:process.env.SHEETLESS_MODEL?'http://127.0.0.1:11434/api/chat':null,MODEL_NAME:process.env.SHEETLESS_MODEL,ICE_SERVERS:process.env.ICE_SERVERS});
    res.writeHead(result.status,{...Object.fromEntries(result.headers),'Set-Cookie':cookie});res.end(Buffer.from(await result.arrayBuffer()));
  }catch{res.writeHead(500).end('Preview request failed.');}
}).listen(port,'127.0.0.1',()=>console.log('Sheetless preview at http://127.0.0.1:'+port));

