import fs from 'node:fs';
import {demo,channels,schemas,day,iso} from '../src/bi/demo.mjs';
import {prepare,analyze,inventory,group,sum,totals} from '../src/bi/engine.mjs';
const data=demo(),p=prepare(data),a=analyze(p),spec={},formulaGuide=new Map();
const serial=d=>d?(Date.parse(d)/day+25569):'';
const mon=i=>iso(Date.UTC(2025,11+i,1)),months=Array.from({length:12},(_,i)=>mon(i));
const num=n=>n??0,div=(a,b)=>b?a/b:0;
const F=(f,v)=>({f:f.replace(/\[@([A-Za-z_]+)\]/g,'[@[$1]]'),v:v??0});
function table(sheet,name,heads,rows,options={}){(spec[sheet]??=[]).push({name,heads,rows,...options})}
const ci=(t,h)=>t+'['+h+']',at=h=>'[@['+h+']]';
const S=(field,...filters)=>'SUMIFS(OrdersT['+field+'],'+filters.join(',')+')';
const q=(h,v)=>'OrdersT['+h+'],'+v;
const sumF=(field,filter,val)=>F(S(field,filter),val);
const skuKey=q('SKU',at('SKU')),mKey=q('Month',at('Month')),chKey=q('Channel',at('Channel'));
const rate=(a,b,n)=>F('IFERROR('+a+'/'+b+',0)',n);
const names=data.Products.map(p=>p.Product_Name),prods=data.Products,skuRows=prods.map(x=>p.rows.filter(o=>o.SKU===x.SKU));
const issueRows=new Set(p.issues.filter(x=>x.sheet==='Orders').map(x=>x.row)),accepted=new Map(p.rows.map(o=>[o.Order_ID,o]));
const qual='IF(COUNTIF(OrdersT[Order_ID],[@Order_ID])>1,"Duplicate",IF(COUNTIF(ProductsT[SKU],[@SKU])<>1,"Unknown SKU",IF(OR([@Selling_Price]<=0,[@Quantity]<=0,COUNT([@[Shipping_Cost]:[Packaging_Cost]])<3,MIN([@[Shipping_Cost]:[Packaging_Cost]])<=0,IFERROR(VLOOKUP([@SKU],ProductsT,4,FALSE),0)<=0),"Check cost / price","Clean")))';
const rawHeads=schemas.Orders,helpers='Quality Month Shipped Kept Returned Billed Refund Net COGS Fulfil Contribution Cohort'.split(' ');
function raw(k,r){return schemas[k].map(h=>/Date$|^Month$/.test(h)?serial(r[h]):r[h])}
table('Orders','OrdersT',[...rawHeads,...helpers],data.Orders.map((r,i)=>{
 const o=accepted.get(r.Order_ID),amt=(h,v)=>F('IF(OR([@Quality]<>"Clean",[@Order_Status]="Cancelled"),0,'+h+')',v||0);
 return [...raw('Orders',r),F(qual,issueRows.has(i+2)?(r.Order_ID===data.Orders[820].Order_ID?'Duplicate':r.SKU==='sk-105'?'Unknown SKU':'Check cost / price'):'Clean'),F('DATE(YEAR([@Order_Date]),MONTH([@Order_Date]),1)',serial(r.Order_Date.slice(0,7)+'-01')),amt('[@Quantity]',o?.Quantity),amt('IF([@Order_Status]="Returned",0,[@Quantity])',o?.units),F('[@Shipped]-[@Kept]',o?.returned||0),amt('[@Quantity]*[@Selling_Price]-[@Discount]',o?.billed),amt('[@Refund_Amount]',o?.refund),F('[@Billed]-[@Refund]',o?.net||0),F('IFERROR([@Kept]*VLOOKUP([@SKU],ProductsT,4,FALSE),0)',o?.cogs||0),amt('SUM([@[Shipping_Cost]:[Packaging_Cost]])+[@Commission]+[@Tax_Expense]',o?.fulfil),F('[@Net]-[@COGS]-[@Fulfil]',o?.contribution||0),F('IFERROR(VLOOKUP([@Customer_ID],CustomersT,6,FALSE),0)',p.first.has(r.Customer_ID)?serial(p.first.get(r.Customer_ID).month+'-01'):0)];
}));
table('Products','ProductsT',schemas.Products,prods.map(r=>raw('Products',r)));
table('Customers','CustomersT',[...schemas.Customers,'Orders','Cohort','First eligible order','Acquisition channel'],data.Customers.map(r=>{
 const o=p.first.get(r.Customer_ID),n=p.rows.filter(x=>x.Customer_ID===r.Customer_ID).length;
 return [...raw('Customers',r),F('COUNTIFS(OrdersT[Customer_ID],[@Customer_ID],OrdersT[Shipped],">0")',n),F('IF([@Orders]=0,0,DATE(YEAR([@[First eligible order]]),MONTH([@[First eligible order]]),1))',o?serial(o.month+'-01'):0),F('IF([@Orders]=0,0,_xlfn.MINIFS(OrdersT[Order_Date],OrdersT[Customer_ID],[@Customer_ID],OrdersT[Shipped],">0"))',o?serial(o.date):0),F('IF([@Orders]=0,"",IFERROR(INDEX(OrdersT[Channel],MATCH(1,INDEX((OrdersT[Customer_ID]=[@Customer_ID])*(OrdersT[Order_Date]=[@[First eligible order]])*(OrdersT[Shipped]>0),0),0)),""))',o?.Channel||'')];
}));
table('Ad_Spend','AdsT',schemas.Ad_Spend,data.Ad_Spend.map(r=>raw('Ad_Spend',r)));
table('Assumptions','Controls',['Control','Value','Meaning'],[
 ['Return rate limit',.15,'Watch above this rate'],['Target LTV:CAC',3,'Minimum healthy multiple'],['Dead stock days',60,'Days without kept sales'],['Star margin',.4,'Minimum gross margin'],['Opening balance',10000,'Fictional opening cash in INR'],['Reporting date',F('MAX(OrdersT[Order_Date])',serial('2026-11-30')),'Last order date'],['Short demand window',30,'Days'],['Long demand window',60,'Days']
]);
table('Assumptions','ExpenseT',['Date','Category','Amount'],data.Expenses.map(r=>raw('Expenses',r)),{start:12});
const quality=1-issueRows.size/data.Orders.length;
table('Data_Cleaning_Checks','Checks',['Check','Result'],[
 ['Raw rows',F('ROWS(OrdersT[Order_ID])',data.Orders.length)],['Clean rows',F('COUNTIF(OrdersT[Quality],"Clean")',data.Orders.length-issueRows.size)],['Duplicate rows',F('COUNTIF(OrdersT[Quality],"Duplicate")',2)],['Unmatched SKU',F('COUNTIF(OrdersT[Quality],"Unknown SKU")',1)],['Cost or price',F('COUNTIF(OrdersT[Quality],"Check cost / price")',2)],['Data quality score',rate('B3','B2',quality)],['Review instructions','Filter Orders → Quality to see every affected source record. Both copies of a duplicate are held.']
]);
const sk=skuRows.map(totals),ranks=sk.map((x,i)=>1+sk.filter((y,j)=>y.cm>x.cm||y.cm===x.cm&&j<i).length);
table('Profit_by_SKU','SkuT',['SKU','Product','Shipped units','Kept units','Billed sales','Returns units','Returns value','Net revenue','COGS','Gross profit','Gross margin','Return rate','Fulfilment fees','Contribution','Status','Rank'],sk.map((v,i)=>{
 const g=skuRows[i],sh=sum(g,'Quantity'),ret=sum(g,'returned'),rr=div(ret,sh),r=i+2;
 return [F('Products!A'+r,prods[i].SKU),F('Products!B'+r,names[i]),...['Shipped','Kept','Billed','Returned','Refund','Net','COGS'].map((k,j)=>sumF(k,skuKey,[sh,v.units,sum(g,'billed'),ret,v.refund,v.net,v.cogs][j])),F('H'+r+'-I'+r,v.gp),rate('J'+r,'H'+r,v.margin),rate('F'+r,'C'+r,rr),sumF('Fulfil',skuKey,v.cost),F('J'+r+'-M'+r,v.cm),F('IF(N'+r+'<0,"Losing Money",IF(L'+r+'>Assumptions!$B$2,"Watch",IF(K'+r+'>=Assumptions!$B$5,"Star","Core")))',v.cm<0?'Losing Money':rr>.15?'Watch':v.margin>=.4?'Star':'Core'),F('RANK(N'+r+',SkuT[Contribution])+COUNTIF(N$2:N'+r+',N'+r+')-1',ranks[i])];
}));
const channelStats=channels.map(ch=>{let g=p.rows.filter(x=>x.Channel===ch),v=totals(g),sp=sum(data.Ad_Spend.filter(x=>x.Channel===ch),'Spend');return {...v,sp,profit:v.cm-sp}});
table('Profit_by_Channel','ChannelT',['Month','Channel','Billed sales','Net revenue','Contribution','Ad spend','New customers','CAC','ROAS proxy','Profit after ads'],data.Ad_Spend.map((d,i)=>{
 const r=i+2,g=p.rows.filter(x=>x.month===d.Month.slice(0,7)&&x.Channel===d.Channel),v=totals(g),n=[...p.first.values()].filter(x=>x.month===d.Month.slice(0,7)&&x.Channel===d.Channel).length;
 return [F('Ad_Spend!A'+r,serial(d.Month)),F('Ad_Spend!B'+r,d.Channel),...['Billed','Net','Contribution'].map((k,j)=>F(S(k,mKey,chKey),[sum(g,'billed'),v.net,v.cm][j])),F('SUMIFS(AdsT[Spend],AdsT[Month],[@Month],AdsT[Channel],[@Channel])',d.Spend),F('COUNTIFS(CustomersT[Cohort],[@Month],CustomersT[Acquisition channel],[@Channel])',n),rate('F'+r,'G'+r,div(d.Spend,n)),rate('D'+r,'F'+r,div(v.net,d.Spend)),F('E'+r+'-F'+r,v.cm-d.Spend)];
}));
const v=a.summary;
table('Customer_Metrics','CustomerKPIs',['Metric','Value'],[
 ['AOV',rate('SUM(OrdersT[Net])','COUNTIF(OrdersT[Shipped],">0")',v.aov)],['Purchase frequency',rate('COUNTIF(OrdersT[Shipped],">0")','COUNTIF(CustomersT[Orders],">0")',v.frequency)],['Repeat rate',rate('COUNTIF(CustomersT[Orders],">=2")','COUNTIF(CustomersT[Orders],">0")',v.repeat)],['Observed LTV',F('B2*B3*Dashboard!B3',v.ltv)],['12-month gross profit LTV',F('IFERROR(B5*365/(MAX(OrdersT[Order_Date])-MIN(OrdersT[Order_Date])+1),0)',v.ltv*365/365)]
]);
table('Customer_Metrics','AcquisitionT',['Channel','Acquired buyers','Cohort gross profit','CAC','LTV','LTV to CAC','Health'],channels.map((ch,i)=>{
 let buyers=[...p.first.values()].filter(o=>o.Channel===ch),ids=new Set(buyers.map(o=>o.Customer_ID)),gp=totals(p.rows.filter(o=>ids.has(o.Customer_ID))).gp,sp=channelStats[i].sp,r=10+i,cac=div(sp,buyers.length),ltv=div(gp,buyers.length);
 return [ch,F('COUNTIF(CustomersT[Acquisition channel],A'+r+')',ids.size),F('SUMIF(CustomersT[Acquisition channel],A'+r+',CustomersT[Buyer GP])',gp),rate('SUMIF(AdsT[Channel],A'+r+',AdsT[Spend])','B'+r,cac),rate('C'+r,'B'+r,ltv),rate('E'+r,'D'+r,div(ltv,cac)),F('IF(D'+r+'=0,"N/A",IF(F'+r+'>=Assumptions!$B$3,"Healthy","Unhealthy"))',!cac?'N/A':ltv/cac>=3?'Healthy':'Unhealthy')];
}),{start:9});
spec.Customers[0].heads.push('Buyer GP');spec.Customers[0].rows.forEach((row,i)=>{const id=data.Customers[i].Customer_ID;row.push(F(S('Net',q('Customer_ID','[@Customer_ID]'))+'-'+S('COGS',q('Customer_ID','[@Customer_ID]')),totals(p.rows.filter(o=>o.Customer_ID===id)).gp))});
table('Customer_Metrics','Cohorts',['First month',...months.map((_,i)=>'M+'+(i+1))],months.map((m,i)=>[F('Ad_Spend!A'+(2+i*4),serial(m)),...months.map((_,j)=>F('IF(EDATE([@[First month]],'+(j+1)+')>MAX(OrdersT[Month]),"",COUNTIFS(OrdersT[Cohort],[@[First month]],OrdersT[Month],EDATE([@[First month]],'+(j+1)+'),OrdersT[Shipped],">0"))',i+j+1>=12?'':p.rows.filter(o=>p.first.get(o.Customer_ID).month===m.slice(0,7)&&o.month===months[i+j+1].slice(0,7)).length))]),{start:17});
const stocks=inventory(p,'2026-11-30');
table('Inventory_Health','StockT',['SKU','Stock','Unit cost','Lead days','Reorder level','Daily 30','Daily 60','Cover days','Reorder alert','Stockout risk','Dead stock','Locked cash'],stocks.map((x,i)=>{
 const r=i+2,sold=d=>S('Kept',skuKey,q('Order_Date','">"&Assumptions!$B$7-'+d)),g=skuRows[i],long=sum(g.filter(o=>o.date>'2026-10-01'),'units')/60;
 return [F('Products!A'+r,x.SKU),...[[5,x.Current_Stock],[4,x.Unit_COGS],[7,x.Supplier_Lead_Time_Days],[6,x.Reorder_Level]].map(([j,v])=>F('VLOOKUP([@SKU],ProductsT,'+j+',FALSE)',v)),rate(sold('Assumptions!$B$8'),'Assumptions!$B$8',x.avg),rate(sold('Assumptions!$B$9'),'Assumptions!$B$9',long),F('IFERROR(B'+r+'/F'+r+',"")',x.cover??''),F('IF(B'+r+'<=E'+r+',"REORDER NOW","OK")',x.Current_Stock<=x.Reorder_Level?'REORDER NOW':'OK'),F('IF(F'+r+'=0,"No demand",IF(H'+r+'<D'+r+',"Will stock out before restock","OK"))',!x.avg?'No demand':x.cover<x.Supplier_Lead_Time_Days?'Will stock out before restock':'OK'),F('IF('+sold('Assumptions!$B$4')+'=0,"Dead","Active")',x.dead?'Dead':'Active'),F('IF(K'+r+'="Dead",B'+r+'*C'+r+',0)',x.locked)];
}));
let balance=10000;const cash=[];
table('Cash_Flow','CashT',['Month','Payout receipts','Purchases proxy','Fulfilment','Ads','Overhead','Net flow','Running cash','Paper profit','Profit less flow','Cash alert','Net revenue'],months.map((m,i)=>{
 const key=m.slice(0,7),g=p.rows.filter(o=>o.month===key),v=totals(g),inc=sum(p.rows.filter(o=>o.payout?.startsWith(key)),'net'),ad=sum(data.Ad_Spend.filter(o=>o.Month===m),'Spend'),flow=inc-v.cogs-v.cost-ad-4800,profit=v.cm-ad-4800,r=i+2;balance+=flow;cash.push({key,balance,profit,flow,net:v.net});
 return [F('Ad_Spend!A'+(2+i*4),serial(m)),F(S('Net',q('Payout_Date','">="&[@Month]'),q('Payout_Date','"<"&EDATE([@Month],1)')),inc),sumF('COGS',mKey,v.cogs),sumF('Fulfil',mKey,v.cost),F('SUMIF(AdsT[Month],[@Month],AdsT[Spend])',ad),F('SUMIFS(ExpenseT[Amount],ExpenseT[Date],">="&[@Month],ExpenseT[Date],"<"&EDATE([@Month],1))',4800),F('B'+r+'-SUM(C'+r+':F'+r+')',flow),F((i?'H'+(r-1):'Assumptions!$B$6')+'+G'+r,balance),F('L'+r+'-SUM(C'+r+':F'+r+')',profit),F('I'+r+'-G'+r,profit-flow),F('IF(H'+r+'<0,"Negative","OK")',balance<0?'Negative':'OK'),sumF('Net',mKey,v.net)];
}));
table('Dashboard','Overview',['Business overview · fictional INR','Value'],[
 ['Total net revenue',F('SUM(SkuT[Net revenue])',v.net)],['Gross margin',rate('SUM(SkuT[Gross profit])','B2',v.margin)],['Contribution margin',F('SUM(SkuT[Contribution])',v.cm)],['Net profit · recorded costs',F('SUM(CashT[Paper profit])',a.profit)],['Order return rate',rate('COUNTIF(OrdersT[Returned],">0")','COUNTIF(OrdersT[Shipped],">0")',v.returnRate)],['Blended CAC',rate('SUM(AdsT[Spend])','COUNTIF(CustomersT[Orders],">0")',a.cac)],['LTV:CAC',rate('Customer_Metrics!B5','B7',div(v.ltv,a.cac))],['Repeat rate',F('Customer_Metrics!B4',v.repeat)],['Estimated cash balance',F('INDEX(CashT[Running cash],ROWS(CashT[Month]))',balance)],['Dead stock value',F('SUM(StockT[Locked cash])',sum(stocks,'locked'))]
]);
const extreme=(field,value)=>'INDEX('+field+',MATCH('+value+',0))';
const channelRank=[...channelStats].map((x,i)=>({...x,name:channels[i]})).sort((a,b)=>b.profit-a.profit);
table('Dashboard','ChannelSummary',['Channel','Profit after ads'],channels.map((c,i)=>[c,F('SUMIF(ChannelT[Channel],[@Channel],ChannelT[Profit after ads])',channelStats[i].profit)]),{start:24});
table('Dashboard','Insights',['Key insights','Finding'],[
 ...['Best product','Worst product','Best channel','Worst channel','Lowest cash month'].map((s,i)=>{
 const f=['SkuT[Contribution]','SkuT[Contribution]','ChannelSummary[Profit after ads]','ChannelSummary[Profit after ads]','CashT[Running cash]'][i],label=i<2?'SkuT[Product]':i<4?'ChannelSummary[Channel]':'CashT[Month]',expr=extreme(label,(i===0||i===2?'MAX':'MIN')+'('+f+'),'+f);
 return [s,F(i===4?'TEXT('+expr+',"mmm yyyy")':expr,[a.products[0].label,a.products.at(-1).label,channelRank[0].name,channelRank.at(-1).name,cash.reduce((a,b)=>a.balance<b.balance?a:b).key][i])];
 })],{start:15});
table('Dashboard','Leaders',['Top five','Contribution','Bottom five','Loss / gain'],Array.from({length:5},(_,i)=>[i+1,20-i].flatMap(k=>[F('INDEX(SkuT[Product],MATCH('+k+',SkuT[Rank],0))',names[ranks.indexOf(k)]),F('INDEX(SkuT[Contribution],MATCH('+k+',SkuT[Rank],0))',sk[ranks.indexOf(k)].cm)])),{start:32});
table('Security_Checklist','Security',['Control','Owner guidance'],[
 ['File encryption','In desktop Excel choose File > Info > Protect Workbook > Encrypt with Password.'],['Formula protection','Formula sheets use worksheet protection to prevent accidental edits.'],['Restricted access','Keep the original in a private folder with named users.'],['PII minimisation','Remove or mask customer IDs, phone numbers and addresses in shared copies.'],['Backups','Keep a versioned encrypted backup and test restoring it.'],['Access review','Record who can read or edit the file and revoke stale access.'],['Cash convention','Purchases equal kept-unit cost in the order month. Fees and overhead are paid when incurred. Cash is modeled.'],['Revenue convention','Discount is per order. Returned stock is fully recovered. Refund reduces revenue once. Prices exclude pass-through GST.'],['Marketing convention','ROAS uses sales channel as an attribution proxy. Zero-spend ratios have no economic meaning.'],['Scope','Fictional December 2025 to November 2026. All flagged orders are held from analysis.']
]);
fs.mkdirSync('samples',{recursive:true});for(const k of Object.keys(schemas)){if(!data[k].length)continue;const rows=[schemas[k],...data[k].map(r=>schemas[k].map(h=>r[h]))];fs.writeFileSync('samples/'+k+'.csv',rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n'))}
fs.writeFileSync('tools/model.json',JSON.stringify({Dashboard:spec.Dashboard,...spec}));
let guide='# Excel formula reference\n\nExamples are taken from the delivered workbook. Table references expand as source rows are added. The product and calendar summary grids are sized for the supplied catalog and twelve-month period.\n';
for(const [sheet,tables] of Object.entries(spec)){guide+='\n## '+sheet+'\n';for(const t of tables){const vertical=['Controls','Checks','Overview','Insights','CustomerKPIs'].includes(t.name);for(const [i,row] of t.rows.entries()){if(i&&!vertical)break;row.forEach((x,j)=>{if(x?.f)guide+='\n- **'+(vertical?row[0]:t.heads[j])+'** uses `='+x.f+'`.\n'})}}}
fs.writeFileSync('samples/Formula-reference.md',guide);
console.log(JSON.stringify({quality,issues:p.issues,v,profit:a.profit,winning:a.products[0],losing:a.products.at(-1),channels:channelRank,dead:stocks.filter(x=>x.dead),short:stocks.filter(x=>x.cover!==null&&x.cover<x.Supplier_Lead_Time_Days),cash},null,1));
