const database=()=>new Promise((resolve,reject)=>{
 const req=indexedDB.open(document.documentElement.dataset.account ? 'sheetless-business-' + document.documentElement.dataset.account : 'sheetless-business',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('workspace');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});
async function transact(mode,action){
 const db=await database();
 return new Promise((resolve,reject)=>{const tx=db.transaction('workspace',mode),request=action(tx.objectStore('workspace'));tx.oncomplete=()=>{db.close();resolve(request.result)};tx.onabort=()=>{db.close();reject(tx.error)};tx.onerror=()=>{db.close();reject(tx.error)}});
}
export const readSaved=()=>transact('readonly',s=>s.get('current'));
export const saveLocal=value=>transact('readwrite',s=>s.put(value,'current'));
export const deleteLocal=()=>transact('readwrite',s=>s.delete('current'));
