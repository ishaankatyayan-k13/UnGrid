import test from 'node:test';
import assert from 'node:assert/strict';
import {backend} from '../src/backend.mjs';
const store=new Map();
const env={BUCKET:{
 async put(k,v,o={}){store.set(k,{v,...o});},async get(k){const r=store.get(k);return r?{json:async()=>JSON.parse(r.v)}:null;},
 async delete(k){store.delete(k);},async list({prefix}){return {objects:[...store].filter(([k])=>k.startsWith(prefix)).map(([key,{customMetadata}])=>({key,customMetadata}))};}
}};
const base='https://sheetless.example';
async function call(who,path,data){
 const r=await backend(new Request(base+'/api/'+path,{method:data?'POST':'GET',headers:{'oai-authenticated-user-id':who,'origin':base,'content-type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
 return {status:r.status,v:await r.json()};
}
test('private project partition and saved source',async()=>{
 const doc={kind:'project',name:'Orders',original:{headers:['ID'],rows:[['001']],types:['text']},steps:[]};
 const {v}=await call('alice','library',doc);
 assert.deepEqual((await call('alice','library/'+v.id)).v,doc);
 assert.equal((await call('bob','library/'+v.id)).status,404);assert.deepEqual((await call('bob','library')).v,[]);
});
test('two accounts exchange media signaling and chat, guests cannot annotate or install, owner ends room',async()=>{
 const a=(await call('alice','rooms/create',{name:'A'})).v;
 const b=(await call('bob','rooms/join',{room:a.room,name:'B'})).v;
 assert.ok(a.owner&&!b.owner);assert.equal((await call('alice','rooms/poll',a)).v.peers.length,2);
 for(const [kind,text] of [['annotation','test'],['package','midnight']])assert.equal((await call('bob','rooms/broadcast',{...b,kind,text})).status,403);
 assert.equal((await call('bob','rooms/broadcast',{...a,kind:'annotation',text:'spoof'})).status,403);
 await call('alice','rooms/broadcast',{...a,kind:'annotation',text:'Look at row 2'});
 await call('alice','rooms/broadcast',{...a,kind:'package',text:'midnight'});
 await call('bob','rooms/broadcast',{...b,kind:'chat',text:'Hi'});
 await call('alice','rooms/signal',{...a,to:b.peer,description:{type:'offer',sdp:'sample'}});
 const events=(await call('bob','rooms/poll',b)).v.messages;
 assert.equal(events.length,4);assert.ok(events.some(e=>e.payload.description?.type==='offer'));
 await call('bob','rooms/ack',{...b,keys:events.map(e=>e.key)});assert.equal((await call('bob','rooms/poll',b)).v.messages.length,0);
 assert.equal((await call('bob','rooms/board',b)).v.length,2);
 await call('alice','rooms/leave',a);assert.equal((await call('bob','rooms/poll',b)).status,410);
});


test('new and late guests follow only the owner presentation',async()=>{
 const slide={revision:crypto.randomUUID(),name:'Orders',selected:'A1',width:1,offset:0,count:0,rows:[{number:1,cells:[['Order ID','Order ID',0]]}]};
 const host=(await call('alice','rooms/create',{name:'Alice',presentation:slide})).v;
 const guest=(await call('bob','rooms/join',{name:'Bob',room:host.room})).v;
 assert.deepEqual((await call('bob','rooms/poll',guest)).v.presentation,slide);
 assert.equal((await call('bob','rooms/poll',{...guest,revision:slide.revision})).v.presentation,null);
 const update={...slide,revision:crypto.randomUUID(),count:1,selected:'A2',rows:[...slide.rows,{number:2,cells:[['8','=4+4',1]]}]};
 assert.equal((await call('bob','rooms/present',{...guest,presentation:update})).status,403);
 assert.equal((await call('alice','rooms/present',{...host,presentation:update})).status,200);
 assert.deepEqual((await call('bob','rooms/poll',{...guest,revision:slide.revision})).v.presentation,update);
 const late=(await call('carol','rooms/join',{name:'Carol',room:host.room})).v;
 assert.deepEqual((await call('carol','rooms/poll',late)).v.presentation,update);
 await call('alice','rooms/leave',host);
 assert.equal((await call('carol','rooms/poll',late)).status,410);
});
