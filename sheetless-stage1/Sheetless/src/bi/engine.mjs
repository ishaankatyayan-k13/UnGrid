import {day,iso,schemas} from './demo.mjs';
export const ratio=(a,b)=>b?a/b:null;
export const sum=(xs,k)=>xs.reduce((s,x)=>s+(typeof k==='function'?k(x):x[k]),0);
export function numeric(v){
 if(v==null||String(v).trim()==='')return null;
 const s=String(v).trim();
 if(!/^-?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/.test(s))return null;
 const n=Number(s.replaceAll(',',''));return Number.isFinite(n)?n:null;
}
export function date(v){
 if(v instanceof Date && Number.isFinite(+v))return iso(v);
 if(typeof v==='number'&&v>0&&v<2958466)return iso((v-25569)*day);
 if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v)))return null;
 return iso(v)===v?v:null;
}
export const group=(xs,key)=>{const m=new Map();for(const x of xs){const k=key(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x)}return m};
export function prepare(data){
 const issues=[],rows=[],clean={},first=new Map(),orderIds=group(data.Orders||[],r=>r.Order_ID);
 const flag=(sheet,i,msg)=>issues.push({sheet,row:i+2,source:data[sheet]?.[i]?._source||sheet,sourceRow:data[sheet]?.[i]?._sourceRow||i+2,issue:msg});
 const currencies=new Set(Object.values(data).flat().map(x=>String(x.Currency||'').trim().toUpperCase()).filter(Boolean));
 const mixed=currencies.size>1;
 const refunds=new Map(),badRefund=new Set(),returnIds=group(data.Returns||[],r=>r.Return_ID);
 (data.Returns||[]).forEach((r,i)=>{
 const amount=numeric(r.Refund_Amount);
 if(!r.Return_ID||returnIds.get(r.Return_ID).length!==1||!orderIds.has(r.Order_ID)||amount===null||amount<0){flag('Returns',i,'Invalid, duplicated or unlinked refund');badRefund.add(r.Order_ID);return}
 const prior=refunds.get(r.Order_ID);refunds.set(r.Order_ID,{amount:(prior?.amount||0)+amount,reason:r.Return_Reason||prior?.reason});
 });
 const suppliers=new Map(),supplierGroups=group(data.Suppliers||[],r=>r.SKU);
 (data.Suppliers||[]).forEach((r,i)=>{const lead=numeric(r.Supplier_Lead_Time_Days);if(!r.SKU||!r.Supplier||lead===null||lead<0||supplierGroups.get(r.SKU).length!==1){flag('Suppliers',i,'Invalid supplier terms');return}suppliers.set(r.SKU,{...r,Supplier_Lead_Time_Days:lead})});
 for(const [table,id] of [['Products','SKU'],['Customers','Customer_ID'],['Ad_Spend',null],['Expenses',null],['Payments',null],['Campaigns',null]]){
 const src=data[table]||[], keys=group(src,r=>id?r[id]:JSON.stringify(schemas[table].map(k=>r[k]??'')));
 clean[table]=src.flatMap((r,i)=>{
 let error='';
 if(keys.get(id?r[id]:JSON.stringify(schemas[table].map(k=>r[k]??''))).length>1)error='Duplicate record';
 if(id&&!r[id])error='Missing identifier';
 const a={...r};if(table==='Products'&&suppliers.has(r.SKU))a.Supplier=suppliers.get(r.SKU).Supplier;
 for(const k of ({Products:['Unit_COGS','Current_Stock','Reorder_Level','Supplier_Lead_Time_Days'],Ad_Spend:['Spend'],Expenses:['Amount'],Payments:['Amount'],Campaigns:['Spend','Clicks','Conversions','Attributed_Revenue']}[table]||[])){
 a[k]=numeric(r[k]);if(k==='Supplier_Lead_Time_Days'&&a[k]===null)a[k]=suppliers.get(r.SKU)?.Supplier_Lead_Time_Days??null;
 if(table==='Products'&&k!=='Unit_COGS'&&a[k]===null){flag(table,i,'Unavailable inventory field '+k);continue}if(a[k]===null||a[k]<0||(k==='Unit_COGS'&&a[k]===0))error='Invalid or missing '+k;
 }
 const dt={Ad_Spend:'Month',Campaigns:'Month',Expenses:'Date',Payments:'Date'}[table];if(dt&&!(a[dt]=date(r[dt])))error='Invalid '+dt;
 if(table==='Payments'&&!['In','Out','Opening'].includes(r.Direction))error='Unknown direction';
 if(table==='Payments'&&r.Due_Date){a.Due_Date=date(r.Due_Date);if(!a.Due_Date)error='Invalid due date'}
 if(table==='Expenses'&&/^(inventory purchases?|cogs|shipping|packaging|advertising|marketing|gateway fees?|marketplace commissions?|tax expense)$/i.test(String(r.Category).trim()))error='Potential overlap with order costs or Ad_Spend. Reconcile before including as overhead.';
 if(table==='Ad_Spend'&&!r.Channel)error='Missing channel';
 if(mixed&&table!=='Customers')error='Mixed currencies require conversion before combining records';
 if(error){flag(table,i,error);return []}return [a];
 });
 }
 const products=new Map(clean.Products.map(p=>[p.SKU,p])),customers=new Map(clean.Customers.map(p=>[p.Customer_ID,p]));
 (data.Orders||[]).forEach((r,i)=>{
 const problems=[],num={},status=r.Order_Status,product=products.get(r.SKU);
 if(mixed)problems.push('Mixed currencies require conversion');
 if(orderIds.get(r.Order_ID).length>1)problems.push('Duplicate Order_ID (all copies held)');
 for(const k of ['Order_ID','Customer_ID','SKU','Channel'])if(!r[k])problems.push('Missing '+k);
 if(!product)problems.push('Unmatched SKU or missing valid product cost');
 if(data.Customers?.length&&!customers.has(r.Customer_ID))problems.push('Unknown customer');
 if(!date(r.Order_Date))problems.push('Invalid order date');
 if(r.Payout_Date&&!date(r.Payout_Date))problems.push('Invalid payout date');
 if(!['Delivered','Returned','Cancelled'].includes(status))problems.push('Unknown order status');
 for(const k of ['Quantity','Selling_Price','Discount','Shipping_Cost','Gateway_Fee','Packaging_Cost','Refund_Amount','Commission','Tax_Expense']){
 const optional=['Refund_Amount','Commission','Tax_Expense'].includes(k);
 num[k]=numeric(r[k]);if(optional&&!(k in r))continue;
 if(num[k]==null||num[k]<0||(['Quantity','Selling_Price','Shipping_Cost','Gateway_Fee','Packaging_Cost'].includes(k)&&num[k]<=0))problems.push('Invalid '+k);
 }
 if(!Number.isInteger(num.Quantity))problems.push('Fractional units');
 const shippingRevenue='Shipping_Revenue' in r?numeric(r.Shipping_Revenue):0;
 if(shippingRevenue===null||shippingRevenue<0)problems.push('Invalid shipping revenue');
 const detailRefund=refunds.get(r.Order_ID);
 if(badRefund.has(r.Order_ID)||(detailRefund&&num.Refund_Amount>0&&Math.abs(num.Refund_Amount-detailRefund.amount)>.005))problems.push('Refund schedules disagree or contain invalid records');
 const gross=num.Quantity*num.Selling_Price,billed=gross-num.Discount+shippingRevenue,refund=detailRefund?.amount??num.Refund_Amount??(status==='Returned'?billed:0);
 if(billed<0||refund>billed)problems.push('Discount or refund exceeds sale');
 if(problems.length){problems.forEach(msg=>flag('Orders',i,msg));return}
 if(status==='Cancelled')return;
 const net=billed-refund,units=status==='Returned'?0:num.Quantity,cogs=units*product.Unit_COGS,fulfil=num.Shipping_Cost+num.Gateway_Fee+num.Packaging_Cost+(num.Commission??0)+(num.Tax_Expense??0);
 const o={...r,...num,shippingRevenue,Return_Reason:r.Return_Reason||detailRefund?.reason,date:date(r.Order_Date),payout:date(r.Payout_Date),month:date(r.Order_Date).slice(0,7),product:product.Product_Name,category:product.Category,city:customers.get(r.Customer_ID)?.City||'Unknown',units,gross,billed,refund,net,cogs,fulfil,contribution:net-cogs-fulfil,returned:status==='Returned'?num.Quantity:0};
 rows.push(o);const prev=first.get(r.Customer_ID);if(!prev||o.date<prev.date)first.set(r.Customer_ID,o);
 });
 const observed=(data.Orders||[]).flatMap(r=>{
 if(!r.Order_ID||orderIds.get(r.Order_ID)?.length!==1||!date(r.Order_Date)||mixed)return [];
 const value=numeric(r.Line_Total);
 if(value!==null&&value>=0)return [{date:date(r.Order_Date),value,channel:r.Channel,sku:r.SKU}];
 return [];
 });
 return {rows,issues,first,...clean,observed,currencies:[...currencies],total:data.Orders?.length||0};
}
export function totals(rows){
 const customers=group(rows,x=>x.Customer_ID),gross=sum(rows,'gross'),net=sum(rows,'net'),cogs=sum(rows,'cogs'),cost=sum(rows,'fulfil'),gp=net-cogs,orders=rows.length;
 return {gross,net,cogs,cost,gp,cm:gp-cost,margin:ratio(gp,net),orders,customers:customers.size,repeat:ratio([...customers.values()].filter(g=>g.length>1).length,customers.size),aov:ratio(net,orders),returnRate:ratio(rows.filter(x=>x.returned).length,orders),refund:sum(rows,'refund'),units:sum(rows,'units'),frequency:ratio(orders,customers.size),ltv:ratio(gp,customers.size)};
}
export function analyze(p,f={}){
 const match=(key,v)=>!f[key]||f[key]===v,when=d=>(!f.start||d>=f.start)&&(!f.end||d<=f.end);
 const rows=p.rows.filter(x=>when(x.date)&&match('channel',x.Channel)&&match('sku',x.SKU)&&match('category',x.category)&&match('city',x.city));
 const summary=totals(rows),roll=k=>[...group(rows,x=>x[k])].map(([name,g])=>({name,...totals(g)})).sort((a,b)=>b.cm-a.cm);
 const allocated=!f.sku&&!f.category&&!f.city,spendRows=p.Ad_Spend.filter(x=>when(x.Month)&&match('channel',x.Channel)),expenseRows=p.Expenses.filter(x=>when(x.Date));
 const spend=allocated&&spendRows.length?sum(spendRows,'Spend'):null,overhead=allocated&&!f.channel&&expenseRows.length?sum(expenseRows,'Amount'):null;
 const selected=new Set(rows);
 const newCustomers=[...p.first.values()].filter(x=>selected.has(x)).length;
 const healthBase=[['Gross margin',summary.margin,.45],['Repeat buyers',summary.repeat,.35],['Kept order rate',summary.orders?1-summary.returnRate:null,.9]];
 const periods=roll('month').sort((a,b)=>a.name.localeCompare(b.name));
 const catalog=new Map(p.Products.map(x=>[x.SKU,x.Product_Name]));
 const prod=roll('SKU').map(x=>({...x,label:catalog.get(x.name)||x.name}));
 return {rows,summary,products:prod,channels:roll('Channel'),months:periods,spend,overhead,profit:spend!==null&&overhead!==null?summary.cm-spend-overhead:null,cac:spend!==null?ratio(spend,newCustomers):null,newCustomers,healthBase};
}
export function inventory(p,asof,days=60){
 const end=Date.parse(asof);
 const bySKU=group(p.rows.filter(o=>Date.parse(o.date)<=end),o=>o.SKU);
 const earliest=p.rows.reduce((n,o)=>Math.min(n,Date.parse(o.date)),Infinity);
 return p.Products.filter(x=>['Current_Stock','Supplier_Lead_Time_Days','Reorder_Level'].every(k=>x[k]!=null)).map(x=>{
 const orders=bySKU.get(x.SKU)||[];
 const sold=n=>sum(orders.filter(o=>Date.parse(o.date)>end-n*day),'units');
 const avg=sold(30)/30,cover=ratio(x.Current_Stock,avg),dead=end-earliest>=(days-1)*day?!sold(days):null,avgStock=numeric(x.Average_Inventory_Units),holding=numeric(x.Annual_Holding_Rate),safety=numeric(x.Safety_Stock)??x.Reorder_Level;
 return {...x,avg,avg60:sold(60)/60,cover,dead,turnover:avgStock>0?sum(orders,'units')/avgStock:null,annualHolding:holding!==null?x.Current_Stock*x.Unit_COGS*holding:null,locked:dead?x.Current_Stock*x.Unit_COGS:0,reorder:Math.max(0,Math.ceil(avg*x.Supplier_Lead_Time_Days+safety-x.Current_Stock))};
 });
}
export function forecast(series,horizon){
 if(series.length<8||!series.some(x=>x!==0))return null;
 const predict=a=>sum(a.slice(-7),x=>x)/7,errors=series.slice(7).map((x,i)=>x-predict(series.slice(i,i+7)));
 const mae=sum(errors,Math.abs)/errors.length,mean=predict(series),total=mean*horizon;
 return {total,mae,lower:total-1.96*mae*horizon,upper:total+1.96*mae*horizon,observations:series.length};
}
