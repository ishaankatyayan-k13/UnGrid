import {schemas} from './demo.mjs';
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function proposals(data){
 const suggestions=[],matches=new Map(),seen=new Map();
 for(const p of data.Products||[]){const k=norm(p.SKU);matches.set(k,[...(matches.get(k)||[]),p.SKU])}
 const canonical=new Set((data.Products||[]).map(x=>x.SKU));
 for(const [i,r] of (data.Orders||[]).entries()){
 const signature=JSON.stringify(Object.entries(r).filter(([k])=>!k.startsWith('_')).sort(([a],[b])=>a.localeCompare(b)));
 if(r.Order_ID&&seen.has(signature)){suggestions.push({i,kind:'duplicate',text:'Exclude identical copy of '+r.Order_ID+' at row '+(i+2)+'; retain row '+(seen.get(signature)+2)});continue}
 seen.set(signature,i);
 const choices=matches.get(norm(r.SKU));if(!canonical.has(r.SKU)&&choices?.length===1)suggestions.push({i,kind:'sku',value:choices[0],text:'Map '+r.SKU+' to '+choices[0]+' at row '+(i+2)});
 }
 return suggestions;
}
export function applyCorrections(data,selected){
 const byRow=new Map(selected.map(s=>[s.i,s]));
 return {...data,Orders:data.Orders.flatMap((r,i)=>{const s=byRow.get(i);return s?.kind==='duplicate'?[]:[s?.kind==='sku'?{...r,SKU:s.value}:r]})};
}