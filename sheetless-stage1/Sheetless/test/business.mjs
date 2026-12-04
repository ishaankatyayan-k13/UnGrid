import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepare,analyze,forecast,date,numeric} from '../src/bi/engine.mjs';
import {demo} from '../src/bi/demo.mjs';
import {mapping,materialize,guess,parseFiles} from '../src/bi/import.mjs';
import {analyst,details,defaults,scenario,projection} from '../src/bi/intelligence.mjs';
import XLSX from '../dist/xlsx.full.min.js';
import fs from 'node:fs/promises';
const order={Order_ID:'A',Order_Date:'2026-01-15',SKU:'P',Customer_ID:'C',Channel:'Web',Order_Status:'Delivered',Quantity:2,Selling_Price:100,Discount:10,Shipping_Cost:15,Packaging_Cost:4,Gateway_Fee:1,Refund_Amount:20};
const product={SKU:'P',Product_Name:'Widget',Category:'Tools',Unit_COGS:60,Current_Stock:4,Reorder_Level:2,Supplier_Lead_Time_Days:5};
const raw={Orders:[order],Products:[product],Ad_Spend:[{Month:'2026-01-01',Channel:'Web',Spend:50}],Expenses:[{Date:'2026-01-10',Category:'Rent',Amount:10}]};
test('Partial refund, retained goods, acquisition and negative profit reconcile',()=>{
 const a=analyze(prepare(raw));assert.equal(a.summary.net,170);assert.equal(a.summary.gp,50);assert.equal(a.summary.cm,30);assert.equal(a.profit,-30);assert.equal(a.cac,50);
 assert.equal(analyze(prepare(raw),{sku:'P'}).profit,null);assert.equal(analyze(prepare(raw),{start:'2026-02-01'}).summary.orders,0);
});
test('Returned, cancelled, conflicting IDs, blanks and zero sales',()=>{
 const returned=prepare({...raw,Orders:[{...order,Order_Status:'Returned',Refund_Amount:190}]});const v=analyze(returned).summary;assert.equal(v.gp,0);assert.equal(v.cm,-20);assert.equal(v.margin,null);
 assert.equal(prepare({...raw,Orders:[order,order]}).issues.length,2);assert.equal(prepare({...raw,Orders:[{...order,Shipping_Cost:''}]}).rows.length,0);
 assert.equal(prepare({...raw,Orders:[{...order,Order_Status:'Cancelled'}]}).rows.length,0);
 assert.deepEqual(prepare({}).rows,[]);assert.equal(date('2026-02-30'),null);assert.equal(numeric('1,23,456.75'),123456.75);assert.equal(numeric('12xxxx'),null);assert.equal(numeric(''),null);
});
test('Demo and workbook match audited totals',async()=>{
 const p=prepare(demo()),a=analyze(p);assert.equal(p.issues.length,5);assert.equal(a.summary.net,1569365);assert.equal(a.profit,-79452);
 const bytes=await fs.readFile('samples/Ecommerce-Profit-Model.xlsx');const wb=XLSX.read(bytes,{type:'buffer'});assert.equal(wb.SheetNames.length,13);assert.equal(wb.Sheets.Dashboard.B5.v,a.profit);assert.ok(wb.Sheets.Dashboard.B5.f);
 const parts=await parseFiles([new File([bytes],'sample.xlsx')],XLSX);const real=analyze(prepare(materialize(parts)));assert.equal(real.summary.net,a.summary.net);assert.equal(real.profit,a.profit);
});
test('Excel 97, multi-file CSV, manual mapping and file limits',async()=>{
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Buyer ID','City'],['C','Pune']]),'Customers');
 const buf=XLSX.write(wb,{type:'buffer',bookType:'biff8'});const files=[new File([buf],'buyers.xls'),new File(['Order_ID,Order_Date\nO1,2026-01-10'],'orders.csv')];
 const parts=await parseFiles(files,XLSX);assert.equal(parts.length,2);assert.equal(materialize(parts).Customers[0].Customer_ID,'C');assert.equal(mapping(['purchase date'],'Orders').Order_Date,0);assert.equal(guess(['SKU','Unit_COGS'],'Products'),'Products');assert.throws(()=>materialize([{...parts[0],map:{SKU:0,City:0}}]));
 await assert.rejects(parseFiles([new File(['text'],'x.exe')],XLSX));await assert.rejects(parseFiles([new File([''],'empty.csv')],XLSX));
});
test('Evidence, backtesting, constant baseline, and scenario isolation',()=>{
 const p=prepare(demo()),a=analyze(p),d=details(p,a,{},defaults);assert.match(analyst('which product',a,d),/Canvas Weekender/);
 assert.equal(forecast(Array(32).fill(4),7).total,28);assert.equal(projection(p.rows.slice(0,3),'net',90),null);
 assert.equal(scenario(a,{price:0,cost:0,volume:0,discount:0,returns:0,shipping:0,overhead:0,ads:0}).profit,a.profit);assert.equal(d.stock.find(x=>x.SKU==='SK120').locked,273880);
});
test('Separate refunds reconcile once and conflicting refunds are held',()=>{
 const detail={Return_ID:'R1',Order_ID:'A',Refund_Amount:20,Return_Reason:'Partial credit'};
 assert.equal(analyze(prepare({...raw,Returns:[detail]})).summary.net,170);
 assert.equal(prepare({...raw,Returns:[{...detail,Refund_Amount:40}]}).rows.length,0);
 assert.equal(prepare({...raw,Orders:[{...order,Currency:'INR'}],Expenses:[{...raw.Expenses[0],Currency:'USD'}]}).rows.length,0);
 assert.equal(prepare({...raw,Products:[{...product,Supplier_Lead_Time_Days:''}],Suppliers:[{SKU:'P',Supplier:'Factory',Supplier_Lead_Time_Days:5}]}).Products[0].Supplier_Lead_Time_Days,5);
});
test('Large order import remains additive and preserves identifiers',()=>{
 const n=20000;const orders=Array.from({length:n},(_,i)=>({...order,Order_ID:String(i).padStart(8,'0')}));
 const a=analyze(prepare({...raw,Orders:orders}));assert.equal(a.summary.net,n*170);assert.equal(a.summary.cm,n*30);assert.equal(a.summary.customers,1);
});
