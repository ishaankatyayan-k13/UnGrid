import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {openLocalStore} from './src/local-store.mjs';
import app from './dist/server/index.js';
import {createCalls} from './src/call-server.mjs';
const port=Number(process.env.PORT||4180);
const publicOrigin=process.env.SHEETLESS_PUBLIC_ORIGIN?new URL(process.env.SHEETLESS_PUBLIC_ORIGIN):null;
if(publicOrigin&&(publicOrigin.protocol!=='https:'||publicOrigin.origin!==process.env.SHEETLESS_PUBLIC_ORIGIN))throw Error('SHEETLESS_PUBLIC_ORIGIN must be an HTTPS origin without a path.');
if (publicOrigin || process.env.GOOGLE_CLIENT_ID || process.env.NODE_ENV === 'production') {
  throw Error('Use the repository-root Next.js app for hosted or signed-in workspaces. This launcher is for isolated local previews.');
}
const allowedHosts=['localhost:'+port,'127.0.0.1:'+port];
const dir=process.env.SHEETLESS_DATA||'.local';
const {db,bucket}=openLocalStore(dir);
const calls=createCalls({db,stage:Number(process.argv.find(x=>/^--stage=[123]$/.test(x))?.slice(-1)||3)});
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

