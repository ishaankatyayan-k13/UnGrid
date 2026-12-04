import {schemas} from './demo.mjs';
import {numeric} from './engine.mjs';
const aliases={
 Order_ID:'order number|invoice id|transaction id',Order_Date:'purchase date|transaction date|sales date',Customer_ID:'buyer id|client id',SKU:'product id|item code|product code',Product_Name:'product name|item name|sku description',Unit_COGS:'cost price|purchase cost|cogs|unit cost',Selling_Price:'unit price|selling price|price',Line_Total:'sales|revenue|sales amount|order value',Quantity:'qty|units',Shipping_Cost:'shipping fee|delivery cost',Channel:'sales channel|platform',Order_Status:'status',Spend:'ad spend|marketing spend',Date:'payment date|expense date',Amount:'payment amount|expense amount',Current_Stock:'stock|on hand',Refund_Amount:'refund|refund amount',City:'region'
};
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
export function mapping(headers,kind){
 const extra={Orders:['Line_Total','Shipping_Revenue'],Products:['Average_Inventory_Units','Annual_Holding_Rate','Safety_Stock'],Payments:['Due_Date','Payment_Status']};
 return Object.fromEntries([...schemas[kind],'Currency',...(extra[kind]||[])].map(k=>[k,headers.findIndex(h=>[k,...(aliases[k]||'').split('|').filter(Boolean)].some(x=>norm(x)===norm(h)))]));
}
export function guess(headers,name){
 if(schemas[name])return name;
 if(['Dashboard','Data_Cleaning_Checks','Profit_by_SKU','Profit_by_Channel','Customer_Metrics','Inventory_Health','Cash_Flow','Security_Checklist','Assumptions'].includes(name))return 'Skip';
 const matches=Object.keys(schemas).map(k=>[k,Object.values(mapping(headers,k)).filter(i=>i>=0).length]).sort((a,b)=>b[1]-a[1]);return matches[0][1]>=2?matches[0][0]:'Skip';
}
function limitZip(bytes){
 const view=new DataView(bytes);if(view.byteLength<4||view.getUint32(0)!==0x504b0304)return;
 let last=view.byteLength-22;while(last>=Math.max(0,view.byteLength-65557)&&view.getUint32(last)!==0x504b0506)last--;
 if(last<0||view.getUint32(last)!==0x504b0506)throw Error('Invalid Excel archive');
 let pos=view.getUint32(last+16,true),sum=0,count=view.getUint16(last+10,true);
 if(count>3000)throw Error('Workbook contains too many parts');
 for(let i=0;i<count;i++){if(pos+46>view.byteLength||view.getUint32(pos)!==0x504b0102)throw Error('Invalid workbook directory');sum+=view.getUint32(pos+24,true);if(sum>100e6)throw Error('Expanded workbook exceeds 100 MB');pos+=46+view.getUint16(pos+28,true)+view.getUint16(pos+30,true)+view.getUint16(pos+32,true)}
}
export async function parseFiles(files,XLSX){
 if(!files.length||files.length>20)throw Error('Select 1–20 files');
 const out=[];let total=0;
 for(const f of files){
 if(!/\.(xlsx?|csv)$/i.test(f.name)||f.size>12e6)throw Error('Use XLS, XLSX or CSV files under 12 MB');
 const bytes=await f.arrayBuffer();limitZip(bytes);
 const wb=XLSX.read(bytes,{type:'array',raw:true,cellDates:true,cellFormula:true,sheetRows:50002});
 for(const name of wb.SheetNames){
 const sh=wb.Sheets[name];if(!sh['!ref'])continue;
 if(name==='Assumptions'&&wb.Sheets.Orders&&sh.A12?.v==='Date'&&sh.B12?.v==='Category'&&sh.C12?.v==='Amount'){
 const extra=XLSX.utils.sheet_to_json(sh,{range:11,header:1,raw:true,blankrows:false});const headers=extra.shift();
 out.push({source:f.name+' / overhead schedule',headers,grid:extra,kind:'Expenses',map:mapping(headers,'Expenses')});
 }
 const range=XLSX.utils.decode_range(sh['!fullref']||sh['!ref']);
 const height=range.e.r-range.s.r+1,width=range.e.c-range.s.c+1;
 if(height>50001||width>160||(total+=height*width)>3e6)throw Error('Import limit is 50,000 rows per sheet, 160 columns and 3 million cells per batch');
 const grid=XLSX.utils.sheet_to_json(sh,{header:1,defval:'',raw:true,blankrows:false});
 if(grid.length<2)continue;
 const headers=grid.shift().map(String);
 const title=name==='Sheet1'?f.name.replace(/\.csv$/i,''):name,kind=guess(headers,title);
 out.push({source:f.name+' / '+name,headers,grid,kind,map:kind==='Skip'?{}:mapping(headers,kind)});
 }
 }
 if(!out.length)throw Error('The selected files contain no data rows');return out;
}
export function materialize(parts){
 const data=Object.fromEntries(Object.keys(schemas).map(k=>[k,[]]));
 for(const t of parts.filter(t=>t.kind!=='Skip')){
 const used=Object.values(t.map).filter(i=>i>=0);if(new Set(used).size!==used.length)throw Error(t.source+' maps one column to multiple fields');
 for(const [i,row] of t.grid.entries()){
 const r=Object.fromEntries(Object.entries(t.map).filter(([,i])=>i>=0).map(([k,i])=>[k,row[i]]));
 r._source=t.source;r._sourceRow=i+2;
 if(t.grossLineTotal&&r.Line_Total!==undefined&&r.Selling_Price===undefined&&numeric(r.Quantity)>0&&numeric(r.Line_Total)!==null)r.Selling_Price=numeric(r.Line_Total)/numeric(r.Quantity);
 data[t.kind].push(r);
 }
 }
 return data;
}
